const datasetUrl = '/campus-geo.json';
const officialMap = 'https://map.hust.edu.cn/OneMapMobile/Home/OneMap';
const routeColor = '#a7432a';
const zoomDuration = 180;
const tapWindow = 300;
const pickDistance = 70;
const text = {
  region: '#5f7161',
  landmark: '#667565',
  campus: '#f1f1e1',
  wood: '#cdd9b4',
  grass: '#dee6c9',
  sport: '#d9e3c8',
  water: '#b9d5d2',
  building: '#e0dccb',
  foodBuilding: '#eabfa4',
  trail: '#fbf6e6',
  street: '#fffaec',
  majorRoad: '#f7e3b4'
};

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function makeElement(tag, className, content) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content) element.textContent = content;
  return element;
}

function makeLink(label, url, className) {
  const link = makeElement('a', className, label);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function buildGraph(data) {
  const graph = new Map();
  const barriers = new Set(data.barriers);
  function connect(from, to, distanceInMetres) {
    if (!graph.has(from)) graph.set(from, new Map());
    graph.get(from).set(to, distanceInMetres);
  }
  for (const road of data.roads) {
    for (let i = 1; i < road.length; i++) {
      const from = road[i - 1];
      const to = road[i];
      if (from === to || barriers.has(from) || barriers.has(to)) continue;
      const length = distance(data.coordinates[from], data.coordinates[to]);
      connect(from, to, length);
      connect(to, from, length);
    }
  }
  return graph;
}

function findNearbyNodes(graph, coordinates, point) {
  const nearest = [];
  for (const key of graph.keys()) {
    const offset = distance(coordinates[key], point);
    if (offset <= 85) nearest.push([key, offset]);
  }
  nearest.sort((a, b) => a[1] - b[1]);
  return nearest.slice(0, 5);
}

function nearestRoadPoint(graph, coordinates, point) {
  let nearest;
  for (const [from, edges] of graph) {
    const origin = coordinates[from];
    for (const [to, length] of edges) {
      if (to <= from || !length) continue;
      const next = coordinates[to];
      const dx = next[0] - origin[0];
      const dy = next[1] - origin[1];
      const projected = ((point[0] - origin[0]) * dx + (point[1] - origin[1]) * dy) / (length ** 2);
      const ratio = Math.max(0, Math.min(1, projected));
      const match = [origin[0] + dx * ratio, origin[1] + dy * ratio];
      const gap = distance(point, match);
      if (gap <= pickDistance && (!nearest || gap < nearest.gap)) {
        nearest = { point: match, gap, entries: [[from, ratio * length], [to, (1 - ratio) * length]] };
      }
    }
  }
  return nearest;
}

function queueEntry(queue, entry) {
  let position = queue.length;
  queue.push(entry);
  while (position > 0) {
    const parent = (position - 1) >> 1;
    if (queue[parent][1] <= entry[1]) break;
    queue[position] = queue[parent];
    position = parent;
  }
  queue[position] = entry;
}

function takeEntry(queue) {
  const first = queue[0];
  const last = queue.pop();
  if (!queue.length) return first;
  let position = 0;
  for (let child = 1; child < queue.length; child = position * 2 + 1) {
    if (child + 1 < queue.length && queue[child + 1][1] < queue[child][1]) child++;
    if (queue[child][1] >= last[1]) break;
    queue[position] = queue[child];
    position = child;
  }
  queue[position] = last;
  return first;
}

function searchGraph(graph, starts, ends, pathCoordinates, exactStart) {
  const queue = [];
  const cost = new Map();
  const back = new Map();
  const endCosts = new Map(ends);
  let best;
  for (const [node, gap] of starts) {
    const costToStart = exactStart ? gap : gap * 3;
    cost.set(node, costToStart);
    queueEntry(queue, [node, costToStart]);
  }
  while (queue.length) {
    const [node, travelled] = takeEntry(queue);
    if (travelled !== cost.get(node)) continue;
    if (best && travelled > best.cost) break;
    if (endCosts.has(node)) {
      const endCost = travelled + 3 * endCosts.get(node);
      if (!best || endCost < best.cost) best = { node, cost: endCost };
    }
    for (const [next, weight] of graph.get(node)) {
      const costThroughHere = travelled + weight;
      if (costThroughHere >= (cost.get(next) ?? Infinity)) continue;
      cost.set(next, costThroughHere);
      back.set(next, node);
      queueEntry(queue, [next, costThroughHere]);
    }
  }
  if (!best) return null;
  const path = [];
  for (let cursor = best.node; cursor !== undefined; cursor = back.get(cursor)) {
    path.push(pathCoordinates[cursor]);
  }
  path.reverse();
  if (exactStart && distance(exactStart, path[0]) > 0.01) path.unshift(exactStart);
  if (path.length < 2) return null;
  const metres = path.slice(1).reduce((sum, point, index) => sum + distance(path[index], point), 0);
  return { path, metres };
}

export function walkingRoute(data, start, hall, graph = buildGraph(data)) {
  const starts = start.entries ?? findNearbyNodes(graph, data.coordinates, start.point);
  const ends = findNearbyNodes(graph, data.coordinates, hall.point);
  return searchGraph(graph, starts, ends, data.coordinates, start.entries && start.point);
}

function measureRoute(path) {
  const segments = [];
  let metres = 0;
  for (let i = 1; i < path.length; i++) {
    const [from, to] = [path[i - 1], path[i]];
    const length = distance(from, to);
    if (!length) continue;
    segments.push({ from, to, length, start: metres });
    metres += length;
  }
  return { segments, metres };
}

function poseAlongRoute({ segments, metres }, progress) {
  const travelled = metres * progress;
  const segment = segments.find(item => travelled <= item.start + item.length) ?? segments.at(-1);
  const { from, to, length, start } = segment;
  const amount = Math.min(1, (travelled - start) / length);
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  return { point: [from[0] + dx * amount, from[1] + dy * amount], heading: Math.atan2(dy, dx) };
}

// Evaluate the ease-out curve at a time fraction; x is the curve's time axis.
function zoomEase(progress) {
  const curve = (t, a, b) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
  let lower = 0;
  let upper = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lower + upper) / 2;
    if (curve(mid, 0.23, 0.32) < progress) lower = mid;
    else upper = mid;
  }
  return curve((lower + upper) / 2, 1, 1);
}

function gcj02([lon, lat]) {
  const x = lon - 105;
  const y = lat - 35;
  const root = Math.sqrt(Math.abs(x));
  const harmonics = (20 * Math.sin(6 * Math.PI * x) + 20 * Math.sin(2 * Math.PI * x)) * 2 / 3;
  const dLat = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * root + harmonics
    + (20 * Math.sin(y * Math.PI) + 40 * Math.sin(y * Math.PI / 3)) * 2 / 3
    + (160 * Math.sin(y * Math.PI / 12) + 320 * Math.sin(y * Math.PI / 30)) * 2 / 3;
  const dLon = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * root + harmonics
    + (20 * Math.sin(x * Math.PI) + 40 * Math.sin(x * Math.PI / 3)) * 2 / 3
    + (150 * Math.sin(x * Math.PI / 12) + 300 * Math.sin(x * Math.PI / 30)) * 2 / 3;
  const radians = lat / 180 * Math.PI;
  const eccentricity = 0.006693421622965943;
  const magic = 1 - eccentricity * Math.sin(radians) ** 2;
  const semiMajor = 6378245;
  return [
    lon + dLon * 180 * Math.sqrt(magic) / (semiMajor * Math.cos(radians) * Math.PI),
    lat + dLat * 180 * magic ** 1.5 / (semiMajor * (1 - eccentricity) * Math.PI)
  ];
}

export function externalWalkingUrl(start, hall) {
  const url = new URL('https://uri.amap.com/navigation');
  const place = (point) => [...(point.amap ?? gcj02(point.coordinates)).map(n => n.toFixed(6)), point.name].join(',');
  url.searchParams.set('from', place(start));
  url.searchParams.set('to', place(hall));
  url.searchParams.set('mode', 'walk');
  url.searchParams.set('src', '喻山一碗');
  url.searchParams.set('callnative', '0');
  return url.href;
}

function linePath(paths, coordinates) {
  const shape = new Path2D();
  for (const path of paths) {
    shape.moveTo(...coordinates[path[0]]);
    for (let index = 1; index < path.length; index++) {
      shape.lineTo(...coordinates[path[index]]);
    }
  }
  return shape;
}

function polyline(points) {
  const path = new Path2D();
  path.moveTo(...points[0]);
  for (const point of points.slice(1)) path.lineTo(...point);
  return path;
}

function drawLayer(context, path, color, width) {
  if (width) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke(path);
  } else {
    context.fillStyle = color;
    context.fill(path);
  }
}

function distanceLabel(metres) {
  return metres >= 1000 ? (metres / 1000).toFixed(1) + ' 公里' : Math.round(metres / 10) * 10 + ' 米';
}

function makeRouteControls(data) {
  const panel = makeElement('section', 'campus-route-panel');
  panel.hidden = true;
  panel.setAttribute('aria-label', '步行路线演示');
  const top = makeElement('div', 'campus-route-head');
  const title = makeElement('strong');
  const close = makeElement('button', 'campus-route-close', '关闭');
  close.type = 'button';
  top.append(title, close);
  const select = makeElement('select');
  select.setAttribute('aria-label', '选择步行起点');
  const custom = makeElement('option', '', '我在这（地图选点）');
  custom.value = 'picked';
  custom.hidden = true;
  select.add(custom);
  for (const point of data.origins) {
    const item = makeElement('option', '', point.name);
    item.value = point.id;
    select.add(item);
  }
  const instruction = makeElement('p', 'campus-route-info');
  instruction.setAttribute('role', 'status');
  const actions = makeElement('div', 'campus-route-actions');
  const playback = makeElement('button', 'campus-route-replay', '重播路线');
  playback.type = 'button';
  playback.hidden = true;
  const menu = makeElement('a', 'campus-route-link', '看食堂菜单');
  const fallback = makeLink('高德步行导航', officialMap, 'campus-route-link');
  actions.append(playback, menu, fallback);
  panel.append(top, select, instruction, actions);
  return { panel, title, close, select, custom, instruction, playback, menu, fallback };
}

export async function mountCampusMap(container, { onSelect, selectedId, onOriginPicked } = {}) {
  const reply = await fetch(datasetUrl);
  if (!reply.ok) throw new Error('校园底图加载失败');
  const data = await reply.json();
  const graph = buildGraph(data);
  const paths = new Map(Object.entries(data.layers).map(([key, value]) => [key, linePath(value, data.coordinates)]));

  const shell = makeElement('div', 'campus-map-shell');
  const surface = makeElement('div', 'campus-map-surface');
  surface.setAttribute('aria-label', '华中科技大学主校区真实地图');
  const canvas = makeElement('canvas', 'campus-map-paint');
  canvas.setAttribute('aria-hidden', 'true');
  const pins = makeElement('div', 'campus-map-pins');
  const legend = makeElement('div', 'campus-map-legend');
  legend.append(makeElement('span', 'campus-map-legend-key', '食堂'), makeElement('span', 'campus-map-legend-key pending', '位置待核'));
  if (data.secondary.some((place) => place.point)) legend.append(makeElement('span', 'campus-map-legend-key offspot', '校外餐饮'));
  const pick = makeElement('button', 'campus-map-pick', '我在这');
  pick.type = 'button';
  pick.setAttribute('aria-label', '我在这，在地图上选起点');
  pick.setAttribute('aria-pressed', 'false');
  const pickerStatus = makeElement('p', 'campus-map-pick-status');
  pickerStatus.setAttribute('role', 'status');
  pickerStatus.hidden = true;
  const player = makeElement('span', 'campus-route-arrow');
  player.setAttribute('aria-hidden', 'true');
  player.hidden = true;
  const originPin = makeElement('span', 'campus-map-origin', '我在这');
  originPin.hidden = true;
  const tools = makeElement('div', 'campus-map-tools');
  const north = makeElement('span', 'campus-map-north', '北');
  north.setAttribute('aria-hidden', 'true');
  const zoomIn = makeElement('button', '', '+');
  zoomIn.setAttribute('aria-label', '放大地图');
  const zoomOut = makeElement('button', '', '−');
  zoomOut.setAttribute('aria-label', '缩小地图');
  const reset = makeElement('button', 'campus-map-reset', '全景');
  [zoomIn, zoomOut, reset].forEach(button => { button.type = 'button'; });
  tools.append(north, zoomIn, zoomOut, reset);
  const caption = makeElement('div', 'campus-map-caption');
  caption.append(makeLink(data.credits.attribution, data.credits.copyright), makeLink('ODbL', data.credits.licenseUrl));
  const routes = makeRouteControls(data);
  surface.append(canvas, pins, player, originPin, legend, pick, pickerStatus, tools, routes.panel, caption);
  shell.append(surface);
  container.replaceChildren(shell);

  const paint = canvas.getContext('2d');
  const view = { width: 0, height: 0, scale: 1, x: 0, y: 0, ratio: 1, fit: 1 };
  const pinElements = new Map();
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let activeId;
  let routeHall;
  let activeRoute;
  let routeDrawing;
  let playback;
  let playbackFrame = 0;
  let repaintId = 0;
  let drag;
  let lastTap;
  let suppressDoubleClickUntil = 0;
  let consumedPick;
  let picking = false;
  let pickedOrigin;
  let zoomMotion;
  let zoomFrame = 0;
  const mobileOverviewLabels = new Set(["baihui", "baijing", "jixian", "east-1", "yunyuan", "east-garden", "east-staff"]);

  function fromWorld(point) {
    return [view.x + point[0] * view.scale, view.y + point[1] * view.scale];
  }

  function pinLocation(button, point) {
    const [x, y] = fromWorld(point);
    button.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    const hidden = x < 1 || x > view.width - 1 || y < 1 || y > view.height - 1;
    button.classList.toggle('outside', hidden);
    if (button.tagName === 'BUTTON') button.tabIndex = hidden ? -1 : 0;
  }

  function renderLabel(label, point, region = false) {
    const [x, y] = fromWorld(point);
    paint.fillStyle = region ? text.region : text.landmark;
    paint.font = region ? '600 12px "Microsoft YaHei UI", sans-serif' : '11px "Microsoft YaHei UI", sans-serif';
    paint.textAlign = 'center';
    paint.fillText(label, x, y);
  }

  function draw() {
    repaintId = 0;
    surface.classList.toggle("campus-map-zoomed", view.scale > view.fit * 1.75);
    paint.setTransform(view.ratio, 0, 0, view.ratio, 0, 0);
    paint.fillStyle = '#f4f1e4';
    paint.fillRect(0, 0, view.width, view.height);
    paint.save();
    paint.translate(view.x, view.y);
    paint.scale(view.scale, view.scale);
    paint.lineJoin = 'round';
    paint.lineCap = 'round';
    drawLayer(paint, paths.get('campus'), text.campus);
    drawLayer(paint, paths.get('campus'), '#cdd6bd', 1 / view.scale);
    for (const group of ['wood', 'grass', 'sport', 'water']) drawLayer(paint, paths.get(group), text[group]);
    drawLayer(paint, paths.get('trail'), text.trail, 1 / view.scale);
    drawLayer(paint, paths.get('street'), '#e3dfcd', 3.9 / view.scale);
    drawLayer(paint, paths.get('street'), text.street, 2.8 / view.scale);
    drawLayer(paint, paths.get('majorRoad'), '#e9d6a9', 6.8 / view.scale);
    drawLayer(paint, paths.get('majorRoad'), text.majorRoad, 5.5 / view.scale);
    drawLayer(paint, paths.get('building'), text.building);
    drawLayer(paint, paths.get('foodBuilding'), text.foodBuilding);
    if (activeRoute) {
      drawLayer(paint, routeDrawing, '#fffdf7', 8 / view.scale);
      drawLayer(paint, routeDrawing, routeColor, 4.5 / view.scale);
      const startPoint = activeRoute.path[0];
      paint.beginPath();
      paint.arc(...startPoint, 5 / view.scale, 0, Math.PI * 2);
      paint.fillStyle = routeColor;
      paint.fill();
      paint.lineWidth = 1.7 / view.scale;
      paint.strokeStyle = '#fff';
      paint.stroke();
    }
    paint.restore();
    if (view.width >= 670 || view.scale > view.fit * 1.8) {
      for (const place of data.landmarks) renderLabel(place.name, place.point);
      if (view.scale < view.fit * 2) {
        renderLabel('西区', [data.size[0] * 0.16, data.size[1] * 0.22], true);
        renderLabel('中区', [data.size[0] * 0.50, data.size[1] * 0.22], true);
        renderLabel('东区', [data.size[0] * 0.84, data.size[1] * 0.22], true);
      }
    }
    for (const point of data.halls) pinLocation(pinElements.get(point.id), point.point);
    for (const place of data.secondary.filter(item => item.point)) pinLocation(pinElements.get(place.id), place.point);
    if (pickedOrigin) {
      const [x, y] = fromWorld(pickedOrigin.point);
      originPin.style.transform = `translate(${x}px, ${y}px) translate(-50%, 11px)`;
    }
    if (playback) positionArrow(playback.progress);
  }

  function repaint() {
    if (!repaintId) repaintId = requestAnimationFrame(draw);
  }

  function keepCampusInView() {
    const pad = 60;
    const maxX = view.width - pad;
    const maxY = view.height - pad;
    view.x = Math.max(pad - data.size[0] * view.scale, Math.min(view.x, maxX));
    view.y = Math.max(pad - data.size[1] * view.scale, Math.min(view.y, maxY));
  }

  function stopZoom() {
    if (zoomFrame) cancelAnimationFrame(zoomFrame);
    zoomFrame = 0;
    zoomMotion = null;
  }

  function resetView() {
    stopZoom();
    view.scale = view.fit;
    view.x = (view.width - data.size[0] * view.scale) / 2;
    view.y = (view.height - data.size[1] * view.scale) / 2;
    repaint();
  }

  function resize() {
    const width = surface.clientWidth;
    const height = surface.clientHeight;
    if (!width || !height) {
      stopPlayback();
      return;
    }
    if (width === view.width && height === view.height) return;
    view.width = width;
    view.height = height;
    view.ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * view.ratio);
    canvas.height = Math.round(height * view.ratio);
    view.fit = Math.min((width - 58) / data.size[0], (height - 34) / data.size[1]);
    if (activeRoute && routeHall) fitRoute(activeRoute.path, routeHall.point);
    else resetView();
  }

  function applyView(target) {
    Object.assign(view, target);
    keepCampusInView();
  }

  function stepZoom(now) {
    const { from, target, started } = zoomMotion;
    const progress = Math.max(0, Math.min(1, (now - started) / zoomDuration));
    if (progress === 1) {
      applyView(target);
      zoomFrame = 0;
      zoomMotion = null;
    } else {
      const fraction = zoomEase(progress);
      const mix = key => from[key] + (target[key] - from[key]) * fraction;
      applyView({ x: mix('x'), y: mix('y'), scale: mix('scale') });
      zoomFrame = requestAnimationFrame(stepZoom);
    }
    repaint();
  }

  function zoom(factor, x = view.width / 2, y = view.height / 2, instant = false) {
    const current = zoomMotion?.target ?? view;
    const scale = Math.max(view.fit, Math.min(view.fit * 6, current.scale * factor));
    if (scale === current.scale) return false;
    const target = scale === view.fit
      ? { x: (view.width - data.size[0] * scale) / 2, y: (view.height - data.size[1] * scale) / 2, scale }
      : { x: x - (x - current.x) * scale / current.scale, y: y - (y - current.y) * scale / current.scale, scale };
    stopZoom();
    if (instant || reduceMotion.matches) {
      applyView(target);
      repaint();
    } else {
      zoomMotion = { from: { x: view.x, y: view.y, scale: view.scale }, target, started: performance.now() };
      zoomFrame = requestAnimationFrame(stepZoom);
    }
    return true;
  }

  function fitRoute(path, destination) {
    stopZoom();
    const axes = [0, 1].map(axis => {
      const values = path.map(point => point[axis]);
      values.push(destination[axis]);
      return [Math.min(...values), Math.max(...values)];
    });
    const availableHeight = Math.max(120, view.height - (view.width < 560 ? 173 : 112));
    const scale = Math.min(
      (view.width - 100) / (axes[0][1] - axes[0][0] + 35),
      availableHeight / (axes[1][1] - axes[1][0] + 45)
    );
    view.scale = Math.max(view.fit, Math.min(view.fit * 4, scale));
    view.x = (view.width - (axes[0][0] + axes[0][1]) * view.scale) / 2;
    view.y = (availableHeight - (axes[1][0] + axes[1][1]) * view.scale) / 2;
    keepCampusInView();
    repaint();
  }

  function select(id) {
    activeId = id;
    if (routeHall && routeHall.id !== id) {
      stopPlayback();
      routeHall = null;
      activeRoute = null;
      routes.panel.hidden = true;
      repaint();
    }
    for (const [key, button] of pinElements) {
      const active = key === id;
      button.classList.toggle('active', active);
      if (button.tagName === 'BUTTON') button.setAttribute('aria-pressed', String(active));
    }
  }

  function positionArrow(progress) {
    const { point, heading } = poseAlongRoute(playback, progress);
    const [x, y] = fromWorld(point);
    player.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${heading}rad)`;
  }

  function stopPlayback() {
    if (playbackFrame) cancelAnimationFrame(playbackFrame);
    playbackFrame = 0;
    playback = null;
    player.hidden = true;
    routes.playback.textContent = '重播路线';
  }

  function runPlayback(now) {
    if (!playback) return;
    playback.progress = Math.max(0, Math.min(1, (now - playback.since) / playback.duration));
    positionArrow(playback.progress);
    if (playback.progress < 1) {
      playbackFrame = requestAnimationFrame(runPlayback);
    } else {
      playbackFrame = 0;
      routes.playback.textContent = '重播路线';
    }
  }

  function playRoute() {
    stopPlayback();
    if (!activeRoute || reduceMotion.matches) return;
    const measured = measureRoute(activeRoute.path);
    if (!measured.metres) return;
    playback = { ...measured, progress: 0, since: performance.now(), duration: Math.max(2600, Math.min(9000, measured.metres / 0.18)) };
    player.hidden = false;
    positionArrow(0);
    routes.playback.textContent = '暂停演示';
    playbackFrame = requestAnimationFrame(runPlayback);
  }

  function togglePlayback() {
    if (playbackFrame) {
      cancelAnimationFrame(playbackFrame);
      playbackFrame = 0;
      routes.playback.textContent = '继续演示';
    } else if (playback?.progress > 0 && playback.progress < 1) {
      playback.since = performance.now() - playback.progress * playback.duration;
      routes.playback.textContent = '暂停演示';
      playbackFrame = requestAnimationFrame(runPlayback);
    } else {
      playRoute();
    }
  }

  function updateRoute() {
    if (!routeHall) return;
    stopPlayback();
    const routeStart = routes.select.value === 'picked' ? pickedOrigin : data.origins.find(point => point.id === routes.select.value);
    if (!routeStart) return;
    originPin.hidden = routeStart !== pickedOrigin;
    const route = walkingRoute(data, routeStart, routeHall, graph);
    activeRoute = route;
    routes.playback.hidden = !route || reduceMotion.matches;
    routes.fallback.href = externalWalkingUrl(routeStart, routeHall);
    routes.fallback.textContent = routeHall.note ? '用高德核对目的地' : '打开高德步行导航';
    if (!route) {
      routes.instruction.textContent = '附近的步道未连通。可以换一个起点。';
      repaint();
      return;
    }
    routeDrawing = polyline(route.path);
    const minutes = Math.max(1, Math.ceil(route.metres / 78));
    const arrival = routeHall.note ? '位置待核，路线到附近步道' : '路线到食堂附近步道，入口以现场为准';
    routes.instruction.textContent = `参考步行约 ${distanceLabel(route.metres)} · ${minutes} 分钟。 ${arrival}。`;
    fitRoute(route.path, routeHall.point);
    playRoute();
  }

  function accessibleHalls(originId) {
    const start = originId === 'picked' ? pickedOrigin : data.origins.find(({ id }) => id === originId);
    if (!start) return [];
    return data.halls.flatMap((hall) => {
      const route = walkingRoute(data, start, hall, graph);
      return route ? [{ id: hall.id, metres: route.metres, distance: distanceLabel(route.metres), minutes: Math.max(1, Math.ceil(route.metres / 78)) }] : [];
    }).sort((a, b) => a.metres - b.metres);
  }

  function focusRoute(id = activeId, originId) {
    const hall = data.halls.find(point => point.id === id);
    if (!hall) return;
    setPicking(false);
    const previousStart = routes.panel.hidden ? '' : routes.select.value;
    select(id);
    routeHall = hall;
    const nearestStarts = [...data.origins].sort((a, b) => distance(a.point, hall.point) - distance(b.point, hall.point));
    const startNearby = nearestStarts.find(start => walkingRoute(data, start, hall, graph)) ?? nearestStarts[0];
    const explicitStart = data.origins.some(({ id }) => id === originId) || (originId === 'picked' && pickedOrigin);
    routes.select.value = (explicitStart && originId) || previousStart || (pickedOrigin ? 'picked' : startNearby.id);
    routes.title.textContent = '路线演示 · ' + hall.name;
    routes.menu.href = '#canteen/' + hall.id;
    routes.panel.hidden = false;
    updateRoute();
    routes.select.focus({ preventScroll: true });
  }

  function setPicking(next) {
    picking = next;
    pick.setAttribute('aria-pressed', String(next));
    canvas.classList.toggle('picking', next);
    surface.classList.toggle('campus-map-choosing', next);
    pickerStatus.hidden = !next;
    if (next) pickerStatus.textContent = '点地图上的步道附近，设置起点。';
  }

  function pickStart(x, y) {
    const location = [(x - view.x) / view.scale, (y - view.y) / view.scale];
    const match = nearestRoadPoint(graph, data.coordinates, location);
    if (!match) {
      pickerStatus.textContent = '这附近没有已绘制的步道，请靠近道路再选一次。';
      return;
    }
    const [west, south, east, north] = data.bounds;
    const coordinates = [west + match.point[0] / data.size[0] * (east - west), north - match.point[1] / data.size[1] * (north - south)];
    pickedOrigin = { name: '我在这', coordinates, ...match };
    stopPlayback();
    suppressDoubleClickUntil = performance.now() + tapWindow;
    consumedPick = { point: [x, y], until: suppressDoubleClickUntil };
    routes.custom.hidden = false;
    routes.select.value = 'picked';
    originPin.hidden = false;
    setPicking(false);
    if (routeHall) {
      updateRoute();
    } else {
      pickerStatus.hidden = false;
      pickerStatus.textContent = '已选起点，可以查看附近食堂。';
      repaint();
    }
    onOriginPicked?.();
  }

  for (const place of data.halls) {
    const button = makeElement('button', 'campus-map-pin');
    button.type = 'button';
    button.dataset.hall = place.id;
    button.dataset.label = place.label;
    button.classList.toggle("overview-label", mobileOverviewLabels.has(place.id));
    button.setAttribute('aria-label', `查看${place.name}${place.note ? '，位置待核' : ''}`);
    if (place.note) {
      button.classList.add('pending');
      button.title = place.note;
    }
    button.append(makeElement('span', 'campus-map-pin-dot'), makeElement('span', 'campus-map-pin-name', place.name));
    button.addEventListener('click', event => {
      if (picking) return;
      if (event.detail && consumedPick?.until > performance.now()) {
        const { left, top } = canvas.getBoundingClientRect();
        if (distance([event.clientX - left, event.clientY - top], consumedPick.point) <= 20) return;
      }
      if (routeHall || pickedOrigin) {
        focusRoute(place.id);
        return;
      }
      select(place.id);
      onSelect?.(place.id);
    });
    pinElements.set(place.id, button);
    pins.append(button);
  }
  for (const place of data.secondary.filter(item => item.point)) {
    // 有坐标的是校外餐饮点，用和食堂一致的图钉；没有坐标的仍是迎新网补充链接。
    if (place.id) {
      const spot = makeLink('', place.source, 'campus-map-offspot');
      spot.dataset.label = place.label || 'below';
      spot.title = '校外餐饮点';
      spot.setAttribute('aria-label', `${place.name}（校外餐饮点）`);
      spot.append(makeElement('span', 'campus-map-offspot-name', place.name));
      pinElements.set(place.id, spot);
      pins.append(spot);
      continue;
    }
    const label = makeLink(place.name, place.source, 'campus-map-other');
    label.title = '迎新网补充餐饮点';
    pinElements.set(place.name, label);
    pins.append(label);
  }

  routes.close.addEventListener('click', () => {
    stopPlayback();
    setPicking(false);
    routes.panel.hidden = true;
    routeHall = null;
    activeRoute = null;
    resetView();
    pinElements.get(activeId)?.focus({ preventScroll: true });
  });
  routes.menu.addEventListener('click', stopPlayback);
  routes.playback.addEventListener('click', togglePlayback);
  routes.select.addEventListener('change', () => {
    setPicking(false);
    updateRoute();
  });
  pick.addEventListener('click', () => {
    if (!picking) stopPlayback();
    setPicking(!picking);
  });
  document.addEventListener('keydown', cancelPicking);
  function cancelPicking(event) {
    if (event.key !== 'Escape' || !picking) return;
    setPicking(false);
    pick.focus({ preventScroll: true });
  }
  zoomIn.addEventListener('click', event => zoom(1.4, undefined, undefined, event.detail === 0));
  zoomOut.addEventListener('click', event => zoom(1 / 1.4, undefined, undefined, event.detail === 0));
  reset.addEventListener('click', resetView);
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    stopZoom();
    drag = { x: event.clientX, y: event.clientY, pointer: event.pointerId, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.pointer) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
    drag.moved = true;
    canvas.classList.add('grabbing');
    view.x += event.clientX - drag.x;
    view.y += event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    keepCampusInView();
    repaint();
  });
  function release(event) {
    if (event.pointerId !== drag?.pointer) return;
    const moved = drag.moved;
    drag = null;
    canvas.classList.remove('grabbing');
    if (moved || event.type !== 'pointerup') return;
    const { left, top } = canvas.getBoundingClientRect();
    const point = [event.clientX - left, event.clientY - top];
    if (picking) {
      pickStart(...point);
      return;
    }
    if (event.pointerType !== 'touch') return;
    const now = performance.now();
    if (lastTap && now - lastTap.time <= tapWindow && distance(point, lastTap.point) <= 28) {
      lastTap = null;
      suppressDoubleClickUntil = now + tapWindow;
      zoom(1.65, ...point);
    } else {
      lastTap = { time: now, point };
    }
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('lostpointercapture', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('dblclick', event => {
    if (picking || performance.now() <= suppressDoubleClickUntil) return;
    const { left, top } = canvas.getBoundingClientRect();
    zoom(1.65, event.clientX - left, event.clientY - top);
  });
  surface.addEventListener('wheel', event => {
    if (event.target !== canvas && !pins.contains(event.target)) return;
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.height : 1);
    if (!delta) return;
    const { left, top } = canvas.getBoundingClientRect();
    const factor = Math.exp(-Math.max(-160, Math.min(160, delta)) / 360);
    if (zoom(factor, event.clientX - left, event.clientY - top) || event.ctrlKey || event.metaKey) event.preventDefault();
  }, { passive: false });
  function onMotionPreferenceChange() {
    if (reduceMotion.matches) stopPlayback();
    routes.playback.hidden = !activeRoute || reduceMotion.matches;
    const target = zoomMotion?.target;
    if (reduceMotion.matches && target) {
      stopZoom();
      applyView(target);
      repaint();
    }
  }
  reduceMotion.addEventListener('change', onMotionPreferenceChange);

  const observer = new ResizeObserver(resize);
  observer.observe(surface);
  resize();
  select(selectedId);
  return { select, focusRoute, accessibleHalls, origins: data.origins, destroy: () => {
    observer.disconnect();
    reduceMotion.removeEventListener('change', onMotionPreferenceChange);
    document.removeEventListener('keydown', cancelPicking);
    stopPlayback();
    stopZoom();
    if (repaintId) cancelAnimationFrame(repaintId);
    if (shell.parentElement === container) shell.remove();
  } };
}
