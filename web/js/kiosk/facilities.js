import { CAMPUS_OVERVIEW } from "/shared/campus.js";

// Metres east and south of map centre. Entrances estimated from the footprint edges.
function coordinates(x,z) {
  const {lat,lng} = CAMPUS_OVERVIEW.mapCenter;
  return {lat: lat-z/110574, lng: lng+x/(111320*Math.cos(lat*Math.PI/180))};
}
export function campusOrigin() {
  const {lat,lng}=CAMPUS_OVERVIEW.mapCenter;
  return [lat,lng];
}
// Local axes parallel and perpendicular to Building 1, in metres.
export const grid = (u,v) => [.96336*u+.26821*v, -.26821*u+.96336*v];
const onGrid = (u,v) => coordinates(...grid(u,v));
// The bank spans the old lane between Buildings 7 and 8, facing the main drive.
export const bankPlot = [16.4, 21.3, -67.1, -58.6];
const rearEnd = onGrid(136.8,104.06);

// Only adjust the corresponding ways in the local OSM extract. The western
// spur and the far end of the rear road led outside the college into grass.
export function campusRoads(roads) {
  const omitted = new Set([
    1018729727, // former western spur
    825163095, // dead end behind the school bank
    309261088, // L-shaped strip beside the service gate
  ]);
  return roads.filter(r => !omitted.has(r.osmId)).map(r => {
    if (r.osmId === 516202845)
      return {...r,path:[...r.path.slice(0,-1), [rearEnd.lat,rearEnd.lng]]};
    return r;
  });
}

function fitCampusPaths(nodes,edges) {
  const last = nodes.findIndex(n => n.id === "osm-5039550272");
  if (last >= 0) nodes[last] = {...nodes[last], ...rearEnd};
  for (const id of ["osm-9396230281","osm-7704938453"]) {
    const spur = nodes.findIndex(n => n.id === id);
    if (spur < 0) continue;
    nodes.splice(spur,1);
    for (let i=edges.length-1; i>=0; i--)
      if ([edges[i].a,edges[i].b].includes(id)) edges.splice(i,1);
  }
  const west = "osm-7704938452", south = "osm-5039553196", east = "j-electronics-it";
  const edgeIndex = (a,b) => edges.findIndex(e => (e.a === a && e.b === b) || (e.a === b && e.b === a));
  const lane = edgeIndex(west,east), drive = edgeIndex(west,south);
  if (lane < 0 || drive < 0) return;
  const turn = "j-bank-turn", corner = "j-bank-corner";
  nodes.push(
    {id:turn, ...onGrid(10.59,-56.7)},
    {id:corner, ...onGrid(33.44,-56.7)}
  );
  // Walk beside the bank, keeping the north-south drive connected.
  edges[lane] = {a:corner,b:east,kind:"walkway"};
  edges[drive] = {a:west,b:turn};
  edges.push({a:turn,b:south}, {a:turn,b:corner,kind:"walkway"});
  const door = nodes.findIndex(n => n.id === "entrance-electronics-it");
  const approach = edgeIndex(east,"entrance-electronics-it");
  if (door >= 0 && approach >= 0) {
    nodes[door] = {...nodes[door], ...onGrid(33.44,-69)};
    edges[approach] = {...edges[approach],kind:"walkway"};
  }
  if (!nodes.some(n => n.buildingId === "school-bank")) {
    const id = "entrance-school-bank";
    nodes.push({id, ...onGrid(bankPlot[0]-.4,(bankPlot[2]+bankPlot[3])/2),
      buildingId:"school-bank",name:"ธนาคารโรงเรียน"});
    edges.push({a:west,b:id,kind:"walkway"});
  }
}
const wcU=-25.2, wcV=18.65;
export function cafeRestroomRing() {
  return [[-6.2,-2.45],[6.2,-2.45],[6.2,2.45],[-6.2,2.45]].map(([u,v])=>{
    const {lat,lng}=coordinates(...grid(wcU+u,wcV+v));
    return [lat,lng];
  });
}
const facilities = [
  ["wc-cafe","ห้องน้ำข้างร้านเพลินแฟ",...grid(wcU,wcV),"j-wc-side",[grid(wcU+6.5,wcV)]],
  ["wc-ict","ห้องน้ำระหว่างอาคาร 10 กับตึก ICT",105.38,4.09,"osm-7755990643",[[73.6,13.8],[101.3,5.5]]],
  ["wc-food","ห้องน้ำข้างแผนกอาหารและโภชนาการ",106.81,82.53,"osm-5039553235",[[92.4,86.9],[100,85]]],
];
export function addFacilities(buildings, graph) {
  const places = [...buildings], nodes = [...graph.nodes], edges = [...graph.edges];
  fitCampusPaths(nodes,edges);
  // Split the main walk so the two spurs are connected at real junctions.
  const north="j-walk-circle", south="j-walk-cross";
  const main=edges.findIndex(e=>[e.a,e.b].includes(north) && [e.a,e.b].includes(south));
  if(main>=0) {
    const a=nodes.find(n=>n.id===north), b=nodes.find(n=>n.id===south);
    const junction=(id,t)=>({id,lat:a.lat+t*(b.lat-a.lat),lng:a.lng+t*(b.lng-a.lng)});
    nodes.push(junction("j-cafe-front",.5),junction("j-wc-side",.723));
    edges.splice(main,1,...[north,"j-cafe-front","j-wc-side"].map((id,i)=>({
      a:id,b:["j-cafe-front","j-wc-side",south][i],kind:"walkway"
    })));
    const cafe=places.find(p=>p.id==="plernfae-cafe");
    if(cafe){
      const old=nodes.findIndex(n=>n.buildingId===cafe.id);
      const entrance={id:old<0?"entrance-plernfae-cafe":nodes[old].id,
        ...coordinates(...grid(-18.3,8.95)),buildingId:cafe.id,name:cafe.name};
      if(old<0) nodes.push(entrance);
      else {
        nodes[old]=entrance;
        for(let i=edges.length-1;i>=0;i--)
          if([edges[i].a,edges[i].b].includes(entrance.id)) edges.splice(i,1);
      }
      edges.push({a:"j-cafe-front",b:entrance.id,kind:"walkway"});
    }
  }
  const lotId = "parking-10", lotName = "ลานจอดรถหน้าอาคาร 10";
  const center = coordinates(...grid(55.7,4.05));
  if (!places.some(b => b.id === lotId))
    places.push({id:lotId, name:lotName, shortName:lotName, category:"ที่จอดรถ",
      description:"ลานจอดรถกลางแจ้งระหว่างอาคาร 10 กับ สอฐ. ภาคกลาง 5",
      latitude:center.lat, longitude:center.lng, accent:"#1265ad", departments:[], floorsDetail:[]});
  if (nodes.some(n=>n.id==="j-building-10") && !nodes.some(n=>n.buildingId===lotId)) {
    nodes.push({id:"entrance-parking-10", ...coordinates(...grid(62.6,13.05)), buildingId:lotId, name:lotName});
    edges.push({a:"j-building-10", b:"entrance-parking-10", kind:"walkway"});
  }
  for (const [id,name,x,z,start,path] of facilities) {
    if (!places.some(b => b.id === id)) {
      const {lat,lng} = coordinates(x,z);
      places.push({id,name,shortName:name,category:"ห้องน้ำ",description:"จุดเข้าห้องน้ำโดยประมาณ",floors:1,
        latitude:lat,longitude:lng,accent:"#077c95",departments:[],floorsDetail:[],restroom:true});
    }
    if (!nodes.some(n=>n.id===start) || nodes.some(n=>n.buildingId===id)) continue;
    let a=start;
    path.forEach(([px,pz],i)=>{
      const end=i===path.length-1, b=(end?"entrance-":"j-")+id;
      nodes.push({id:b,...coordinates(px,pz),...(end?{buildingId:id,name}:{})});
      edges.push({a,b,kind:"walkway"});
      a=b;
    });
  }
  return {places,network:{...graph,nodes,edges}};
}
