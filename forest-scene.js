// 森林環境使用共用幾何與實例化花草，保留手機上的 3D 互動效能。
function buildForestScene(scene, smallDevice) {
  let seed = 24816;
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const material = color => new THREE.MeshStandardMaterial({ color, roughness: 0.92 });
  const leafMaterials = [0x2e642c, 0x4e872c, 0x77a63c, 0x9db94e].map(material);
  const bark = material(0x917149);
  const stone = material(0x8d9482);
  const moss = material(0x6c943e);
  const sphere = new THREE.SphereGeometry(1, 12, 9);
  const rockShape = new THREE.IcosahedronGeometry(1, 1);
  const cylinder = new THREE.CylinderGeometry(0.65, 1, 1, 9);
  const rootShape = new THREE.CylinderGeometry(0.035, 1, 1, 9);
  const staticMeshes = [];
  const ripples = [];

  // 程序化樹皮、木紋與織紋，不增加外部圖片下載。
  const barkCanvas = document.createElement('canvas');
  barkCanvas.width = 128; barkCanvas.height = 512;
  const barkCtx = barkCanvas.getContext('2d');
  barkCtx.fillStyle = '#b29a75'; barkCtx.fillRect(0, 0, 128, 512);
  for (let i = 0; i < 60; i++) {
    const x = i * 2.2;
    barkCtx.strokeStyle = i % 3 ? '#80684980' : '#e0cc9b80';
    barkCtx.lineWidth = i % 4 === 0 ? 3 : 1;
    barkCtx.beginPath(); barkCtx.moveTo(x, 0);
    barkCtx.bezierCurveTo(x + 8, 160, x - 9, 350, x + 3, 512); barkCtx.stroke();
  }
  bark.map = new THREE.CanvasTexture(barkCanvas);
  bark.map.encoding = THREE.sRGBEncoding;
  bark.bumpMap = bark.map; bark.bumpScale = 0.08;

  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = woodCanvas.height = 512;
  const woodCtx = woodCanvas.getContext('2d');
  woodCtx.fillStyle = '#dcb783'; woodCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 110; i++) {
    const y = i * 4.7;
    woodCtx.strokeStyle = i % 4 ? '#a8754140' : '#fff0c960';
    woodCtx.beginPath(); woodCtx.moveTo(0, y);
    woodCtx.bezierCurveTo(170, y + Math.sin(i) * 6, 340, y - 5, 512, y); woodCtx.stroke();
  }
  for (let y = 64; y < 512; y += 64) {
    woodCtx.fillStyle = '#8f633b70'; woodCtx.fillRect(0, y, 512, 2);
  }
  const woodTexture = new THREE.CanvasTexture(woodCanvas);
  woodTexture.encoding = THREE.sRGBEncoding;
  const linenCanvas = document.createElement('canvas');
  linenCanvas.width = linenCanvas.height = 64;
  const linenCtx = linenCanvas.getContext('2d');
  linenCtx.fillStyle = '#eee4cc'; linenCtx.fillRect(0, 0, 64, 64);
  linenCtx.strokeStyle = '#cabc9e'; linenCtx.lineWidth = 1;
  for (let i = 0; i < 64; i += 4) {
    linenCtx.beginPath(); linenCtx.moveTo(i, 0); linenCtx.lineTo(i, 64);
    linenCtx.moveTo(0, i); linenCtx.lineTo(64, i); linenCtx.stroke();
  }
  const linenTexture = new THREE.CanvasTexture(linenCanvas);
  linenTexture.wrapS = linenTexture.wrapT = THREE.RepeatWrapping;
  linenTexture.repeat.set(16, 16);

  function oval(parent, geometry, mat, x, y, z, sx, sy, sz) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    staticMeshes.push(mesh);
    return mesh;
  }

  function branch(parent, from, to, width, geometry = cylinder) {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const mesh = new THREE.Mesh(geometry, bark);
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.scale.set(width, start.distanceTo(end), width);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.sub(start).normalize());
    mesh.castShadow = true;
    parent.add(mesh);
    staticMeshes.push(mesh);
  }

  // 柔和的草地紋理；中央留白讓家具、人物與花叢有清楚的層次。
  const groundCanvas = document.createElement('canvas');
  groundCanvas.width = groundCanvas.height = 512;
  const groundCtx = groundCanvas.getContext('2d');
  groundCtx.fillStyle = '#6b943c';
  groundCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    groundCtx.strokeStyle = ['#4f7e30', '#8ba94a', '#afbd60', '#5c8735'][i % 4];
    const x = random() * 512, y = random() * 512;
    groundCtx.beginPath();
    groundCtx.moveTo(x, y);
    groundCtx.lineTo(x + random() * 3 - 1.5, y - 2 - random() * 4);
    groundCtx.stroke();
  }
  const groundTexture = new THREE.CanvasTexture(groundCanvas);
  groundTexture.encoding = THREE.sRGBEncoding;
  groundTexture.wrapS = groundTexture.wrapT = THREE.RepeatWrapping;
  groundTexture.repeat.set(14, 14);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshStandardMaterial({ map: groundTexture, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.045;
  ground.receiveShadow = true;
  scene.add(ground);

  const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.05, 3.05, 0.08, 80), new THREE.MeshStandardMaterial({ map: woodTexture, roughness: 0.8 }));
  deck.position.set(0.3, -0.035, 0.7); deck.scale.set(1.25, 1, 1.08);
  deck.receiveShadow = true; scene.add(deck);
  const rug = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.65, 0.055, 64), new THREE.MeshStandardMaterial({ color: 0xfff0d5, bumpMap: linenTexture, bumpScale: 0.025, roughness: 1 }));
  rug.position.set(0.3, 0.015, 0.7);
  rug.scale.set(1.25, 1, 1.08);
  rug.receiveShadow = true;
  scene.add(rug);
  [2.2, 2.48].forEach(radius => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius, radius + 0.045, 64), material(0xe2c9a4));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0.3, 0.047, 0.7);
    ring.scale.set(1.25, 1.08, 1);
    scene.add(ring);
  });

  function tree(x, z, height, width) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const lean = (random() - 0.5) * height * 0.18;
    branch(group, [0, 0, 0], [lean * 0.4, height * 0.4, 0.08], width);
    branch(group, [lean * 0.4, height * 0.4, 0.08], [lean, height * 0.82, -0.12], width * 0.7);
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 0.4 + random() * 0.3;
      branch(group, [0, 0.35, 0], [Math.cos(angle) * width * 2, 0.02, Math.sin(angle) * width * 2], width * 0.43, rootShape);
    }
    const crown = new THREE.Group();
    crown.position.y = height * 0.68;
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.4;
      const spread = height * (i === 0 ? 0 : 0.24);
      const xLeaf = Math.cos(angle) * spread;
      const zLeaf = Math.sin(angle) * spread;
      const yLeaf = i === 0 ? height * 0.23 : (i % 3) * height * 0.08;
      branch(group, [0.12, height * 0.5, 0], [xLeaf, height * 0.68 + yLeaf, zLeaf], width * 0.3);
      oval(crown, sphere, leafMaterials[i % 4], xLeaf, yLeaf, zLeaf, height * 0.26, height * 0.17, height * 0.24);
    }
    for (let i = 0; i < (smallDevice ? 14 : 26); i++) {
      const angle = i * 2.4;
      const spread = height * (0.21 + (i % 3) * 0.045);
      const leaf = oval(crown, sphere, leafMaterials[i % 4], Math.cos(angle) * spread, (i % 4) * height * 0.065, Math.sin(angle) * spread, height * 0.07, height * 0.025, height * 0.04);
      leaf.rotation.z = Math.sin(angle) * 0.5;
    }
    group.add(crown);
    scene.add(group);
  }

  // 後景較高、較密；左右近景大樹形成參考圖的樹冠框景。
  for (let i = 0; i < 23; i++) {
    tree(-18 + i * 1.6, -11 - random() * 11, 8 + random() * 5, 0.3 + random() * 0.22);
  }
  [[-7, -6, 8, 0.7], [-10, -2, 10, 0.8], [9, -7, 9, 0.7], [11, -1, 10, 0.85],
    [-7.4, 2.1, 8, 0.95], [8.4, 2, 8.6, 1], [-5.5, -8, 9, 0.55], [3.8, -10, 10, 0.6]]
    .forEach(args => tree(...args));

  function mossRock(x, z, size, y = 0) {
    const rock = oval(scene, rockShape, stone, x, y + size * 0.35, z, size, size * 0.58, size * 0.8);
    rock.rotation.y = random() * Math.PI;
    oval(scene, sphere, moss, x - size * 0.08, y + size * 0.75, z, size * 0.83, size * 0.13, size * 0.65);
  }
  [[-5.1, 4.1, 1.1], [5, 3.4, 1], [-5, -2.8, 0.8], [4.6, -5.8, 1.15],
    [-2.1, -4.4, 0.85], [0.1, -4.6, 1.25], [2, -4.7, 0.9], [-4.2, 5.7, 0.5]]
    .forEach(args => mossRock(...args));

  // 右側的彎曲溪流與兩段小瀑布。
  const streamX = z => 6.1 + Math.sin(z * 0.58) * 0.75;
  const waterCanvas = document.createElement('canvas');
  waterCanvas.width = waterCanvas.height = 128;
  const waterCtx = waterCanvas.getContext('2d');
  waterCtx.fillStyle = '#59bfc2';
  waterCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 70; i++) {
    waterCtx.strokeStyle = i % 3 ? 'rgba(229,255,241,.25)' : 'rgba(255,255,255,.7)';
    waterCtx.lineWidth = 1 + random() * 2;
    const x = random() * 128, y = random() * 128;
    waterCtx.beginPath(); waterCtx.moveTo(x, y); waterCtx.lineTo(x + 8 + random() * 25, y); waterCtx.stroke();
  }
  const waterTexture = new THREE.CanvasTexture(waterCanvas);
  waterTexture.encoding = THREE.sRGBEncoding;
  waterTexture.wrapS = waterTexture.wrapT = THREE.RepeatWrapping;
  waterTexture.repeat.set(1, 5);
  const waterMat = new THREE.MeshStandardMaterial({ map: waterTexture, color: 0xa1e9de, metalness: 0.15, roughness: 0.25, transparent: true, opacity: 0.92 });
  const foamMat = new THREE.MeshBasicMaterial({ color: 0xedfff6, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
  [[-15, -6, 0.76], [-6, -2.6, 0.4], [-2.6, 1.7, 0.025]].forEach(([start, end, height]) => {
    const vertices = [], indices = [];
    for (let i = 0; i <= 30; i++) {
      const z = start + (end - start) * i / 30;
      const x = streamX(z), width = 0.65 + 0.1 * Math.sin(z * 2);
      vertices.push(x - width, height, z, x + width, height, z);
      if (i < 30) { const n = i * 2; indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: 31 }, (_, i) => [0, i / 30, 1, i / 30]).flat(), 2));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    scene.add(new THREE.Mesh(geometry, waterMat));
    for (let z = start; z <= end; z += 0.8) {
      [-1, 1].forEach(side => mossRock(streamX(z) + side * (0.9 + random() * 0.15), z, 0.35 + random() * 0.25, height - 0.05));
    }
  });
  [[-6, 0.76, 0.4], [-2.6, 0.4, 0.025]].forEach(([z, top, bottom]) => {
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(1.18, top - bottom), waterMat);
    fall.position.set(streamX(z), (top + bottom) / 2, z + 0.012);
    scene.add(fall);
    for (let i = 0; i < 5; i++) {
      const ripple = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.12, 24), foamMat);
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.set(streamX(z) + (i - 2) * 0.18, bottom + 0.008, z + 0.3);
      scene.add(ripple);
      ripples.push({ mesh: ripple, phase: i * 0.65 });
    }
  });

  // 共用實例網格繪製花瓣、花心與草葉。
  const flowerCenters = [];
  for (let i = 0; i < (smallDevice ? 420 : 780); i++) {
    const x = random() * 17 - 8.5, z = random() * 14 - 7;
    if ((Math.abs(x) < 4.2 && z > -4.8 && z < 4.2) || Math.abs(x - streamX(z)) < 1.25) continue;
    flowerCenters.push([x, z, 0.16 + random() * 0.42]);
  }
  const flowerMaterials = [0xfffaf0, 0xffdf75, 0xefabc8, 0xbca2da].map(material);
  const petals = flowerMaterials.map(mat => new THREE.InstancedMesh(sphere, mat, flowerCenters.length * 5));
  const centers = new THREE.InstancedMesh(sphere, material(0xf1bd48), flowerCenters.length);
  const stems = new THREE.InstancedMesh(cylinder, material(0x53833b), flowerCenters.length);
  const dummy = new THREE.Object3D();
  const counts = [0, 0, 0, 0];
  flowerCenters.forEach(([x, z, h], index) => {
    const color = index % 4;
    dummy.position.set(x, h / 2, z); dummy.scale.set(0.015, h, 0.015); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); stems.setMatrixAt(index, dummy.matrix);
    dummy.position.set(x, h, z); dummy.scale.set(0.045, 0.03, 0.045); dummy.updateMatrix(); centers.setMatrixAt(index, dummy.matrix);
    for (let p = 0; p < 5; p++) {
      const angle = p * Math.PI * 2 / 5;
      dummy.position.set(x + Math.cos(angle) * 0.065, h, z + Math.sin(angle) * 0.065);
      dummy.scale.set(0.065, 0.026, 0.04); dummy.rotation.y = -angle; dummy.updateMatrix();
      petals[color].setMatrixAt(counts[color]++, dummy.matrix);
    }
  });
  petals.forEach((mesh, i) => { mesh.count = counts[i]; scene.add(mesh); });
  scene.add(centers, stems);

  const bladeGeo = new THREE.BufferGeometry();
  bladeGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.045, 0, 0, 0.045, 0, 0, 0.018, 0.25, 0], 3));
  bladeGeo.computeVertexNormals();
  const grass = new THREE.InstancedMesh(bladeGeo, new THREE.MeshStandardMaterial({ color: 0x6e9d3d, side: THREE.DoubleSide, roughness: 1 }), smallDevice ? 1100 : 2200);
  let grassCount = 0;
  for (let i = 0; i < grass.instanceMatrix.count; i++) {
    const x = random() * 23 - 11.5, z = random() * 22 - 13;
    if ((Math.abs(x) < 3.9 && z > -5 && z < 4) || Math.abs(x - streamX(z)) < 1.25) continue;
    dummy.position.set(x, 0, z); dummy.scale.setScalar(0.5 + random()); dummy.rotation.set(0, random() * Math.PI, 0); dummy.updateMatrix();
    grass.setMatrixAt(grassCount++, dummy.matrix);
  }
  grass.count = grassCount; scene.add(grass);

  // 林緣的粉紫色穗狀花。
  const spikeColors = [material(0xc79bd5), material(0xeca9bf), material(0xd2b9e1)];
  for (let i = 0; i < 44; i++) {
    const side = i % 2 ? -1 : 1;
    const x = side * (5.5 + random() * 2), z = -6 + random() * 13;
    if (Math.abs(x - streamX(z)) < 1.2) continue;
    const height = 0.55 + random() * 0.55;
    oval(scene, cylinder, leafMaterials[0], x, height * 0.45, z, 0.018, height * 0.9, 0.018);
    for (let j = 0; j < 6; j++) {
      const size = 0.11 - j * 0.012;
      oval(scene, sphere, spikeColors[i % 3], x, height * 0.45 + j * 0.085, z, size, 0.09, size);
    }
  }

  // 寬葉灌木環繞後方石台，畫面中央不放置遮擋互動的植栽。
  for (let i = 0; i < 42; i++) {
    const x = random() * 17 - 8.5, z = -4.8 - random() * 3;
    if (Math.abs(x - streamX(z)) < 1.4) continue;
    for (let j = 0; j < 4; j++) {
      const leaf = oval(scene, sphere, leafMaterials[(i + j) % 4], x + Math.cos(j * 2) * 0.22, 0.25 + j * 0.08, z + Math.sin(j * 2) * 0.22, 0.32, 0.09, 0.14);
      leaf.rotation.z = (j - 1.5) * 0.32;
    }
  }

  // 前景繡球花與林間石燈，留出動物及中央療癒區的視線。
  const hydrangeaColors = [material(0xb6a0de), material(0xe0a6c9), material(0x8eabd4)];
  [[-6.4, 5.5], [6.8, 5.4], [-7.1, 1.5], [7.5, 1], [-5, -5.3], [4, -5.5]].forEach(([x, z], bushIndex) => {
    for (let i = 0; i < 9; i++) {
      const angle = i * 2.4;
      const leaf = oval(scene, sphere, leafMaterials[i % 3], x + Math.cos(angle) * 0.4, 0.25, z + Math.sin(angle) * 0.4, 0.4, 0.09, 0.19);
      leaf.rotation.z = Math.sin(angle) * 0.4;
    }
    for (let head = 0; head < 3; head++) {
      const hx = x + Math.cos(head * 2.1) * 0.3, hz = z + Math.sin(head * 2.1) * 0.3;
      const hy = 0.55 + head * 0.12;
      for (let i = 0; i < 24; i++) {
        const angle = i * 2.4, radius = Math.sqrt(i / 24) * 0.32;
        oval(scene, sphere, hydrangeaColors[(bushIndex + head) % 3], hx + Math.cos(angle) * radius, hy + Math.sqrt(0.11 - radius * radius) * 0.65, hz + Math.sin(angle) * radius, 0.095, 0.065, 0.095);
      }
    }
  });
  const lantern = new THREE.Group(); lantern.position.set(-6.6, 0, 1.5);
  oval(lantern, cylinder, stone, 0, 0.16, 0, 0.4, 0.3, 0.4);
  oval(lantern, cylinder, stone, 0, 0.65, 0, 0.18, 0.8, 0.18);
  oval(lantern, cylinder, stone, 0, 1.08, 0, 0.52, 0.12, 0.52);
  const lanternGlow = new THREE.MeshStandardMaterial({ color: 0xffe7aa, emissive: 0xffb73d, emissiveIntensity: 0.75 });
  oval(lantern, new THREE.BoxGeometry(1, 1, 1), lanternGlow, 0, 1.4, 0, 0.43, 0.5, 0.43);
  for (const x of [-0.27, 0.27]) for (const z of [-0.27, 0.27]) {
    oval(lantern, cylinder, bark, x, 1.4, z, 0.045, 0.6, 0.045);
  }
  oval(lantern, new THREE.ConeGeometry(1, 1, 8), stone, 0, 1.83, 0, 0.7, 0.35, 0.7);
  scene.add(lantern);

  // 圖中的鹿、兔子與藍色小鳥，皆為可隨鏡頭旋轉的立體模型。
  const deer = new THREE.Group();
  const deerHead = new THREE.Group();
  deerHead.position.set(-0.34, 0.78, 0);
  deer.add(deerHead);
  const deerMat = material(0xc5945d), cream = material(0xffefcd), dark = material(0x493b30);
  oval(deer, sphere, deerMat, 0, 0.61, 0, 0.48, 0.28, 0.22);
  oval(deerHead, sphere, deerMat, -0.34, 0.91, 0, 0.15, 0.32, 0.15);
  oval(deerHead, sphere, deerMat, -0.43, 1.16, 0, 0.24, 0.19, 0.16);
  oval(deerHead, sphere, cream, -0.57, 1.09, 0.05, 0.12, 0.09, 0.12);
  [-1, 1].forEach(side => {
    const ear = oval(deerHead, sphere, deerMat, -0.37, 1.4, side * 0.17, 0.085, 0.21, 0.06); ear.rotation.x = side * 0.5;
    oval(deerHead, sphere, dark, -0.5, 1.19, side * 0.14, 0.025, 0.027, 0.016);
    [-0.28, 0.3].forEach(x => oval(deer, cylinder, deerMat, x, 0.26, side * 0.14, 0.055, 0.5, 0.055));
  });
  for (let i = 0; i < 9; i++) oval(deer, sphere, cream, -0.12 + (i % 3) * 0.17, 0.66 + Math.floor(i / 3) * 0.07, 0.205, 0.035, 0.025, 0.014);
  oval(deer, sphere, cream, 0.45, 0.75, 0, 0.1, 0.08, 0.08);
  // 頭頸回正，讓身體與頭部一同朝向右前方。
  deerHead.children.forEach(part => part.position.sub(deerHead.position));
  deerHead.rotation.y = 0;
  deer.position.set(-6.2, 0.03, -0.5); deer.rotation.y = 2.1; scene.add(deer);

  const bunny = new THREE.Group(), white = material(0xfff7e9), pink = material(0xe9b3b2);
  oval(bunny, sphere, white, 0, 0.26, 0, 0.22, 0.28, 0.2);
  oval(bunny, sphere, white, 0, 0.53, 0.06, 0.2, 0.18, 0.18);
  [-1, 1].forEach(side => {
    const ear = oval(bunny, sphere, white, side * 0.09, 0.84, 0.02, 0.065, 0.23, 0.055); ear.rotation.z = -side * 0.18;
    const inner = oval(bunny, sphere, pink, side * 0.09, 0.85, 0.069, 0.035, 0.17, 0.012); inner.rotation.z = -side * 0.18;
    oval(bunny, sphere, dark, side * 0.07, 0.55, 0.218, 0.014, 0.02, 0.012);
    oval(bunny, sphere, white, side * 0.15, 0.08, 0.12, 0.12, 0.07, 0.15);
  });
  oval(bunny, sphere, pink, 0, 0.49, 0.24, 0.025, 0.018, 0.012);
  oval(bunny, sphere, white, 0.2, 0.2, -0.12, 0.1, 0.1, 0.1);
  bunny.position.set(5, 0.95, 3.4); bunny.rotation.y = -0.35; scene.add(bunny);

  const bird = new THREE.Group(), blue = material(0x77bbd4);
  oval(bird, sphere, blue, 0, 0.16, 0, 0.23, 0.15, 0.13);
  oval(bird, sphere, blue, 0.17, 0.29, 0, 0.13, 0.13, 0.12);
  oval(bird, sphere, cream, 0.06, 0.12, 0.07, 0.15, 0.09, 0.08);
  oval(bird, sphere, dark, 0.22, 0.32, 0.095, 0.018, 0.018, 0.01);
  const beak = oval(bird, new THREE.ConeGeometry(0.035, 0.12, 6), material(0xe1af52), 0.33, 0.27, 0, 1, 1, 1); beak.rotation.z = -Math.PI / 2;
  const tail = oval(bird, sphere, blue, -0.25, 0.18, 0, 0.18, 0.045, 0.07); tail.rotation.z = -0.35;
  bird.position.set(-5.1, 1.08, 4.1); bird.rotation.y = -0.4; scene.add(bird);

  // 樹木、苔石與靜態動物共用實例批次，藍鳥、白兔與米鹿保留獨立網格供點擊辨識。
  scene.updateMatrixWorld(true);
  const batches = new Map();
  staticMeshes.forEach(mesh => {
    if (mesh.parent === bird || mesh.parent === bunny || mesh.parent === deer || mesh.parent === deerHead) return;
    const key = mesh.geometry.uuid + mesh.material.uuid;
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(mesh);
  });
  batches.forEach(meshes => {
    const batch = new THREE.InstancedMesh(meshes[0].geometry, meshes[0].material, meshes.length);
    batch.castShadow = true;
    batch.receiveShadow = true;
    meshes.forEach((mesh, index) => {
      batch.setMatrixAt(index, mesh.matrixWorld);
      mesh.parent.remove(mesh);
    });
    scene.add(batch);
  });

  // 帶柔邊的陽光光束及漂浮微光。
  const beamCanvas = document.createElement('canvas'); beamCanvas.width = 64; beamCanvas.height = 128;
  const beamCtx = beamCanvas.getContext('2d');
  const gradient = beamCtx.createLinearGradient(0, 0, 64, 0);
  gradient.addColorStop(0, 'rgba(255,235,158,0)'); gradient.addColorStop(0.5, 'rgba(255,235,158,0.18)'); gradient.addColorStop(1, 'rgba(255,235,158,0)');
  beamCtx.fillStyle = gradient; beamCtx.fillRect(0, 0, 64, 128);
  const beamMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(beamCanvas), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const sunbeams = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.7 + i * 0.12, 11), beamMat);
    beam.position.set(1.4 + i * 1.2, 5.6, -8 - (i % 2) * 2); beam.rotation.z = -0.38; sunbeams.add(beam);
  }
  scene.add(sunbeams);
  const motePositions = [];
  for (let i = 0; i < 55; i++) motePositions.push(random() * 20 - 10, random() * 6 + 0.3, random() * 15 - 10);
  const moteGeo = new THREE.BufferGeometry(); moteGeo.setAttribute('position', new THREE.Float32BufferAttribute(motePositions, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: 0xffe7a0, size: 0.045, transparent: true, opacity: 0.65, depthWrite: false }));
  scene.add(motes);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    bird,
    bunny,
    deer,
    woodTexture,
    linenTexture,
    sunbeams,
    update(time) {
      if (reduceMotion) return;
      waterTexture.offset.y = -time * 0.07;
      ripples.forEach(({ mesh, phase }) => { mesh.scale.setScalar(1 + ((time * 0.7 + phase) % 1) * 3); });
      motes.position.y = Math.sin(time * 0.25) * 0.18;
    }
  };
}
