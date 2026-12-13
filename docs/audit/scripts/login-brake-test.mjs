// Admin login brake test (local only, throwaway servers with no admin password and no database).
// 15 wrong logins with a forged first X-Forwarded-For entry + one proxy-appended "real" IP.
// The brake blocks an IP after 10 failures for 15 minutes.
const base = process.argv[2];
const real = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
const codes = {};
for (let i = 0; i < 15; i++) {
  const res = await fetch(`${base}/api/auth/adminLogin`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": `10.8.${i}.1, ${real}` },
    body: JSON.stringify({ username: "nobody-test", password: "wrong-password" }),
  });
  await res.arrayBuffer();
  codes[res.status] = (codes[res.status] ?? 0) + 1;
}
console.log(`${base} 15 wrong logins (forged first entry, real ${real}): ${JSON.stringify(codes)}`);
