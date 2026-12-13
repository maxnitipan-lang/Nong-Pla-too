import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { COOKIE_NAME } from "../shared/const.js";
import { adminRouter } from "./adminRouter.js";
import { askCampusChat, isChatConfigured } from "./chat.js";
import { serverTimingHeader, timingLogLine, withTiming } from "./timing.js";
import { markDisputed } from "./chatLearning.js";
import { countAiUse } from "./aiStore.js";
import { isAiSource, readFeedbackToken } from "./chatFeedback.js";
import { allow } from "./rateLimit.js";

/** Chat questions one IP may send per minute (kiosk + phones behind the college Wi-Fi share an address). */
const CHAT_ASK_PER_MINUTE = Math.max(10, Number(process.env.CHAT_ASK_PER_MINUTE) || 60);
import {
  getCampusBuildings,
  getCampusNews,
  getCampusSettings,
  getUserRowByOpenId,
  getWalkNetwork,
  upsertUser,
} from "./db.js";
import {
  USER_COOKIE_MAX_AGE_MS,
  USER_COOKIE_NAME,
  clearLoginFailures,
  isLocalLoginAvailable,
  isLoginBlocked,
  mintUserToken,
  recordLoginFailure,
  usernameToOpenId,
  verifyPassword,
} from "./_core/localAccounts.js";
import { getWalkingRoute } from "./walkingRoute.js";
import {
  ADMIN_COOKIE_MAX_AGE_MS,
  ADMIN_COOKIE_NAME,
  isPasswordAdminEnabled,
  mintAdminToken,
  verifyAdminPassword,
} from "./_core/adminSession.js";
import { getSessionCookieOptions } from "./_core/cookies.js";
import { isStaff } from "../shared/roles.js";
import { systemRouter } from "./_core/systemRouter.js";
import { publicProcedure, router } from "./_core/trpc.js";

/** Username of the built-in owner account (password = ADMIN_PASSWORD). */
const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || "admin").trim().toLowerCase();

/** Personal accounts need a DB and a signing secret. */
const isLocalLoginConfigured = () => Boolean(process.env.DATABASE_URL) && isLocalLoginAvailable();

const latLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const appRouter = router({
  system: systemRouter,
  admin: adminRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      ctx.res.clearCookie(ADMIN_COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      ctx.res.clearCookie(USER_COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true };
    }),

    /** Whether the /admin page should show a password form (ADMIN_PASSWORD set). */
    // Also true when personal accounts exist — the form serves both kinds of login.
    adminLoginEnabled: publicProcedure.query(() => isPasswordAdminEnabled() || isLocalLoginConfigured()),

    /**
     * Old API: { password } checks the shared ADMIN_PASSWORD.
     * New: { username, password } signs in a personal account from the admin panel.
     */
    adminLogin: publicProcedure
      .input(
        z.object({
          username: z.string().trim().min(1, "กรอกชื่อผู้ใช้").max(64),
          password: z.string().min(1).max(200),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (isLoginBlocked(ctx.req)) {
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message: "ใส่รหัสผิดหลายครั้งเกินไป — รอ 15 นาทีแล้วลองใหม่",
          });
        }
        const cookieOptions = getSessionCookieOptions(ctx.req);

        // The owner account from .env (ADMIN_USERNAME + ADMIN_PASSWORD) — always an admin,
        // so there is a way in even before any account exists in the database.
        const isOwner = input.username.trim().toLowerCase() === ADMIN_USERNAME;
        if (!isOwner) {
          const row = await getUserRowByOpenId(usernameToOpenId(input.username)).catch(() => undefined);
          if (!row || !isStaff(row.role) || !verifyPassword(input.password, row.passwordHash)) {
            recordLoginFailure(ctx.req);
            throw new TRPCError({ code: "UNAUTHORIZED", message: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" });
          }
          clearLoginFailures(ctx.req);
          await upsertUser({ openId: row.openId, lastSignedIn: new Date() });
          ctx.res.cookie(USER_COOKIE_NAME, mintUserToken(row.openId, row.passwordHash), {
            ...cookieOptions,
            maxAge: USER_COOKIE_MAX_AGE_MS,
          });
          return { success: true };
        }

        if (!verifyAdminPassword(input.password)) {
          recordLoginFailure(ctx.req);
          throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "รหัสผ่านไม่ถูกต้อง",
          });
        }
        clearLoginFailures(ctx.req);
        ctx.res.cookie(ADMIN_COOKIE_NAME, mintAdminToken(), {
          ...cookieOptions,
          maxAge: ADMIN_COOKIE_MAX_AGE_MS,
        });
        return { success: true };
      }),

    adminLogout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(ADMIN_COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      ctx.res.clearCookie(USER_COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true };
    }),
  }),

  campus: router({
    buildings: publicProcedure.query(() => getCampusBuildings()),
    news: publicProcedure.query(() => getCampusNews()),
    settings: publicProcedure.query(() => getCampusSettings()),

    /**
     * New (not in the old API): walking route from the user's GPS position to a
     * building, proxied to OpenRouteService so the key stays on the server.
     * A mutation (POST) so the user's location never lands in URL/access logs.
     * null = no route available → the client draws a straight dashed line.
     */
    walkingRoute: publicProcedure
      .input(
        z
          .object({
            from: latLngSchema,
            /** Route to a building… */
            buildingId: z.string().trim().min(1).max(64).optional(),
            /** …or to a point, e.g. the campus gate for people coming from outside. */
            to: latLngSchema.optional(),
          })
          .refine(v => Boolean(v.buildingId) !== Boolean(v.to), "ระบุ buildingId หรือ to อย่างใดอย่างหนึ่ง")
      )
      .mutation(async ({ input }) => {
        if (input.to) return getWalkingRoute(input.from, input.to);
        const building = (await getCampusBuildings()).find(b => b.id === input.buildingId);
        const lat = Number(building?.latitude);
        const lng = Number(building?.longitude);
        if (!building?.latitude || !Number.isFinite(lat) || !Number.isFinite(lng)) {
          return null;
        }
        return getWalkingRoute(input.from, { lat, lng });
      }),

    /**
     * New (not in the old API): the campus walkway graph. Routing + turn-by-turn
     * runs in the browser over this (shared/walkNetwork.js), so it also works offline.
     */
    walkNetwork: publicProcedure.query(() => getWalkNetwork()),
  }),

  chat: router({
    configured: publicProcedure.query(() => isChatConfigured()),
    /**
     * 👍 / 👎 under an answer. `token` is the `feedback` the answer came with (signed by the server,
     * so only questions it really answered and recorded can be rated). 👎 puts the question in
     * /admin/learned as "ถูกโต้แย้ง", with the start of the answer the visitor saw.
     */
    feedback: publicProcedure
      .input(z.object({ token: z.string().min(1).max(4000), good: z.boolean() }))
      .mutation(async ({ input, ctx }) => {
        if (!allow(ctx.req, "chat-feedback", 20)) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "ให้คะแนนบ่อยเกินไป" });
        const rated = readFeedbackToken(input.token);
        if (!rated) throw new TRPCError({ code: "BAD_REQUEST", message: "คำตอบนี้ให้คะแนนไม่ได้แล้ว" });
        // Only answers the AI made count in the "การใช้งาน AI" numbers.
        if (isAiSource(rated.source)) void countAiUse(input.good ? "liked" : "disliked");
        if (!input.good) await markDisputed(rated.question, rated.lang, `ผู้ใช้กด 👎 คำตอบ: ${rated.answer}`, { noteFromServer: true });
        return { success: true };
      }),
    ask: publicProcedure
      .input(
        z.object({
          messages: z
            .array(
              z.object({
                role: z.enum(["system", "user", "assistant"]),
                content: z.string().trim().min(1).max(4000),
              })
            )
            .min(1)
            .max(30),
          /** New (optional): the reply will be read aloud → short, no markdown. */
          spoken: z.boolean().optional(),
          /** New (optional): asked on the kiosk → "how far from here" uses the kiosk location. */
          atKiosk: z.boolean().optional(),
          /** New (optional): the reply will be read with the AI voice → start making it right away. */
          aiVoice: z.boolean().optional(),
          /** New (optional): "en" = the visitor uses the English version → reply in English. */
          lang: z.enum(["th", "en"]).optional(),
          /** New (optional): the phone's GPS, sent only when the visitor turned location on. Not stored. */
          position: z
            .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(1_000_000).optional() })
            .optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        // Every new question can be a paid Gemini call. The limit is per IP and generous on purpose:
        // the college Wi-Fi shares one address, so a whole class asking at once must still get through.
        if (!allow(ctx.req, "chat-ask", CHAT_ASK_PER_MINUTE)) {
          throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "ถามถี่เกินไป รอสักครู่แล้วถามใหม่นะคะ" });
        }
        try {
          // The visitor closed the page or the browser cancelled the request: stop the AI work too.
          const cancel = new AbortController();
          ctx.res?.on?.("close", () => {
            if (!ctx.res.writableEnded) cancel.abort();
          });
          const { result, timing } = await withTiming(() =>
            askCampusChat(input.messages, { spoken: input.spoken, atKiosk: input.atKiosk, aiVoice: input.aiVoice, lang: input.lang, position: input.position, signal: cancel.signal })
          );
          // Step times only (no question text): Server-Timing for the browser's network panel, one log line for Render.
          if (!ctx.res?.headersSent) ctx.res?.setHeader?.("Server-Timing", serverTimingHeader(timing));
          console.log(`[chat] ${result?.source ?? "other"} ${timingLogLine(timing)}`);
          return result;
        } catch (error) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: error instanceof Error ? error.message : "เกิดข้อผิดพลาดในการเรียก AI",
          });
        }
      }),
  }),
});
