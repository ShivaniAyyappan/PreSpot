import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Building2,
  Camera,
  ChevronDown,
  ChevronUp,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Tag,
} from 'lucide-react';
import { RISK_COLORS, RISK_LABELS } from '../../config/riskConfig';
import { lonLatToLocalMeters } from '../../features/geospatial/geoUtils';
import { formatChainage, getDisplayChainageKm } from '../../features/geospatial/segmentUtils';
import { useAppStore } from '../../stores/useAppStore';
import type { CameraMode, QualityPreset, RoadSegment } from '../../types';
import {
  buildOffsetStripGeometry,
  buildRoadRibbonGeometry,
  buildSweptProfileGeometry,
  buildVehicleInstance,
  createAsphaltPBR,
  createBuildingFacadePBRSet,
  createConcreteBarrierPBR,
  createContactShadowTexture,
  createCurvedPalmTrunkGeometry,
  createGantrySignTexture,
  createMilestoneTexture,
  createNeemCanopyGeometry,
  createPalmCrownGeometry,
  createSeededRng,
  createSharedVehicleAssets,
  createSkyDomeTexture,
  createTerrainPBR,
  fbm2D,
  noise2D,
  type VehicleKind,
} from './proceduralAssets';

// Pre-allocated math helpers — zero GC inside animation loop
const _pos = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _look = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _targetGoal = new THREE.Vector3();
const _dummy = new THREE.Object3D();

interface TrafficUnit {
  mesh: THREE.Group;
  wheels: THREE.Object3D[];
  wheelRadius: number;
  t: number;
  speedNorm: number;
  speedMps: number;
  laneOffset: number;
  direction: 1 | -1;
}

interface Highway3DSceneProps {
  onReturnToMap?: () => void;
  className?: string;
}

const detectSoftwareWebGL = (): boolean => {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
};

export const Highway3DScene: React.FC<Highway3DSceneProps> = ({
  onReturnToMap,
  className = '',
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const corridor = useAppStore((s) => s.corridor);
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const qualityPreset = useAppStore((s) => s.qualityPreset);
  const cameraMode = useAppStore((s) => s.cameraMode);
  const trafficPaused = useAppStore((s) => s.trafficPaused);
  const show3DBuildings = useAppStore((s) => s.show3DBuildings);
  const show3DRiskMarkers = useAppStore((s) => s.show3DRiskMarkers);
  const show3DAnnotations = useAppStore((s) => s.show3DAnnotations);
  const riskFilter = useAppStore((s) => s.riskFilter);
  const scenarioApplied = useAppStore((s) => s.scenarioApplied);
  const scenarioConditions = useAppStore((s) => s.scenarioConditions);
  const activeScenarioResult = useAppStore((s) => s.activeScenarioResult);

  const selectSegment = useAppStore((s) => s.selectSegment);
  const setQualityPreset = useAppStore((s) => s.setQualityPreset);
  const setCameraMode = useAppStore((s) => s.setCameraMode);
  const setTrafficPaused = useAppStore((s) => s.setTrafficPaused);
  const setShow3DBuildings = useAppStore((s) => s.setShow3DBuildings);
  const setShow3DRiskMarkers = useAppStore((s) => s.setShow3DRiskMarkers);
  const setShow3DAnnotations = useAppStore((s) => s.setShow3DAnnotations);

  const pausedRef = useRef(trafficPaused);
  pausedRef.current = trafficPaused;
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  cameraModeRef.current = cameraMode;
  const cameraTransitionActiveRef = useRef(true);
  const selectSegmentRef = useRef(selectSegment);
  selectSegmentRef.current = selectSegment;
  const buildingsGroupRef = useRef<THREE.Group | null>(null);
  const riskGroupRef = useRef<THREE.Group | null>(null);
  const annotationsGroupRef = useRef<THREE.Group | null>(null);
  const resetCamTriggerRef = useRef<() => void>(() => {});
  const scenarioSpeedMultRef = useRef(1);
  const rainIntensityRef = useRef(0);
  const sceneLiveRef = useRef<{
    applyScenarioVisuals: () => void;
    applyRiskFilter: () => void;
  } | null>(null);
  const scenarioStateRef = useRef({
    applied: scenarioApplied,
    conditions: scenarioConditions,
    result: activeScenarioResult,
    riskFilter,
  });
  scenarioStateRef.current = {
    applied: scenarioApplied,
    conditions: scenarioConditions,
    result: activeScenarioResult,
    riskFilter,
  };

  const windowData = useMemo(() => {
    if (!corridor || corridor.segments.length === 0) return null;
    let centerIdx = -1;
    if (selectedSegmentId) {
      centerIdx = corridor.segments.findIndex((s) => s.id === selectedSegmentId);
    }
    if (centerIdx < 0) {
      let bestScore = -1;
      corridor.segments.forEach((s, i) => {
        if ((s.assessment.overallScore ?? -1) > bestScore) {
          bestScore = s.assessment.overallScore ?? -1;
          centerIdx = i;
        }
      });
    }
    if (centerIdx < 0) centerIdx = 0;
    const radius = qualityPreset === 'low' ? 6 : qualityPreset === 'balanced' ? 8 : 10;
    const start = Math.max(0, centerIdx - radius);
    const end = Math.min(corridor.segments.length - 1, centerIdx + radius);
    const segments = corridor.segments.slice(start, end + 1);
    const centerSeg = corridor.segments[centerIdx];
    return { segments, centerSeg, startIdx: start, endIdx: end };
  }, [corridor, selectedSegmentId, qualityPreset]);

  useEffect(() => {
    if (buildingsGroupRef.current) buildingsGroupRef.current.visible = show3DBuildings;
  }, [show3DBuildings]);
  useEffect(() => {
    if (riskGroupRef.current) riskGroupRef.current.visible = show3DRiskMarkers;
  }, [show3DRiskMarkers]);
  useEffect(() => {
    if (annotationsGroupRef.current) annotationsGroupRef.current.visible = show3DAnnotations;
  }, [show3DAnnotations]);

  useEffect(() => {
    cameraTransitionActiveRef.current = true;
  }, [cameraMode]);

  useEffect(() => {
    sceneLiveRef.current?.applyScenarioVisuals();
  }, [scenarioApplied, scenarioConditions, activeScenarioResult]);

  useEffect(() => {
    sceneLiveRef.current?.applyRiskFilter();
  }, [riskFilter]);

  // Shortcut 'H' hides/shows controls for unobstructed environment inspection
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /INPUT|TEXTAREA|SELECT/.test(target.tagName)) return;
      if (e.key === 'h' || e.key === 'H') setHudCollapsed((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !windowData || !corridor) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && qualityPreset !== 'low',
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const targetDpr = isSoftwareGl
      ? 1
      : qualityPreset === 'high'
        ? Math.min(window.devicePixelRatio, 2)
        : Math.min(window.devicePixelRatio, 1.5);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setPixelRatio(targetDpr);
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl && qualityPreset !== 'low';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    const onContextRestored = () => {
      setWebglFailed(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const { texture: skyTex, horizonColor } = createSkyDomeTexture(0.72, 0.39);
    const asphaltPBR = createAsphaltPBR(maxAniso);
    const barrierPBR = createConcreteBarrierPBR(maxAniso);
    const terrainPBR = createTerrainPBR(maxAniso);
    const facadeSet = createBuildingFacadePBRSet(maxAniso);
    const contactShadowTex = createContactShadowTexture();
    const milestoneTex = createMilestoneTexture(String(Math.round(getDisplayChainageKm(windowData.centerSeg))));

    textures.push(
      skyTex,
      asphaltPBR.map,
      asphaltPBR.normalMap,
      asphaltPBR.roughnessMap,
      barrierPBR.map,
      barrierPBR.normalMap,
      terrainPBR.map,
      terrainPBR.normalMap,
      facadeSet.commercial.map,
      facadeSet.commercial.normalMap,
      facadeSet.commercial.roughnessMap,
      facadeSet.residential.map,
      facadeSet.residential.normalMap,
      facadeSet.residential.roughnessMap,
      facadeSet.institutional.map,
      facadeSet.institutional.normalMap,
      facadeSet.institutional.roughnessMap,
      contactShadowTex,
      milestoneTex
    );

    // Outdoor golden-afternoon atmosphere with matching horizon perspective fog
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(horizonColor);
    scene.fog = new THREE.FogExp2(horizonColor, 0.00105);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    scene.environment = envTex;
    scene.environmentIntensity = 0.72;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.6, 2400);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 14;
    controls.maxDistance = 460;
    controls.addEventListener('start', () => {
      cameraTransitionActiveRef.current = false;
    });

    // Physically balanced afternoon South Indian daylight rig (natural neutral-warm, zero blue wash)
    const hemi = new THREE.HemisphereLight(0xebeef0, 0x6f654e, 0.96);
    scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xfff1d8, 2.6);
    sunLight.position.set(210, 148, 130);
    if (renderer.shadowMap.enabled) {
      sunLight.castShadow = true;
      const mapSize = qualityPreset === 'high' ? 2048 : 1024;
      sunLight.shadow.mapSize.set(mapSize, mapSize);
      sunLight.shadow.camera.near = 20;
      sunLight.shadow.camera.far = 680;
      sunLight.shadow.camera.left = -210;
      sunLight.shadow.camera.right = 210;
      sunLight.shadow.camera.top = 210;
      sunLight.shadow.camera.bottom = -210;
      sunLight.shadow.bias = -0.0004;
      sunLight.shadow.normalBias = 0.045;
      sunLight.shadow.radius = 2.5;
    }
    scene.add(sunLight);

    // Subtle neutral-warm ambient bounce fill opposite the sun
    const fillLight = new THREE.DirectionalLight(0xd9dcd2, 0.44);
    fillLight.position.set(-160, 110, -140);
    scene.add(fillLight);

    // Sky dome enclosing the entire horizon
    const skyGeo = new THREE.SphereGeometry(1850, 32, 20);
    const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
    scene.add(new THREE.Mesh(skyGeo, skyMat));
    geometries.push(skyGeo);
    materials.push(skyMat);

    // Convert window segment coordinates into metric space
    const origin = windowData.centerSeg.midpoint;
    const curvePts: THREE.Vector3[] = [];
    windowData.segments.forEach((seg, idx) => {
      const coords = seg.geometry.coordinates;
      const limit = idx === windowData.segments.length - 1 ? coords.length : coords.length - 1;
      for (let i = 0; i < limit; i++) {
        const local = lonLatToLocalMeters(coords[i][0], coords[i][1], origin[0], origin[1]);
        curvePts.push(new THREE.Vector3(local.east, 0, -local.north));
      }
    });

    if (curvePts.length < 2) {
      return () => {
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
        controls.dispose();
        geometries.forEach((g) => g.dispose());
        materials.forEach((m) => m.dispose());
        textures.forEach((t) => t.dispose());
        envTex.dispose();
        renderer.dispose();
      };
    }

    const roadCurve = new THREE.CatmullRomCurve3(curvePts, false, 'catmullrom', 0.22);
    const totalLenM = roadCurve.getLength();
    const roadHalfWidth = 10.6;

    // Sample curve points once for fast distance-to-road queries (terrain flattening + placement)
    const sampleCount = 120;
    const roadSamples: Array<{ x: number; z: number }> = [];
    for (let i = 0; i <= sampleCount; i++) {
      roadCurve.getPointAt(i / sampleCount, _pos);
      roadSamples.push({ x: _pos.x, z: _pos.z });
    }
    const distToRoadXZ = (x: number, z: number): number => {
      let bestSq = Infinity;
      for (let i = 0; i < roadSamples.length; i++) {
        const dx = x - roadSamples[i].x;
        const dz = z - roadSamples[i].z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestSq) bestSq = dSq;
      }
      return Math.sqrt(bestSq);
    };

    // Height function: flat near the highway corridor, gently undulating low Tamil Nadu hills beyond
    const terrainHeightAt = (x: number, z: number): number => {
      const d = distToRoadXZ(x, z);
      if (d < 24) return -0.35;
      const blend = THREE.MathUtils.smoothstep(d, 24, 155);
      const ridge = THREE.MathUtils.smoothstep(d, 190, 620);
      const rolling = (fbm2D(x * 0.0055 + 10, z * 0.0055 + 10, 3) - 0.38) * 14 * blend;
      const distantHills = Math.max(0, fbm2D(x * 0.0028 + 31, z * 0.0028 + 17, 4) - 0.42) * 115 * ridge;
      return -0.35 + rolling + distantHills;
    };

    // Undulating FBM terrain mesh with paired albedo + normalMap + subtle biome vertex colors
    const terrainSegs = qualityPreset === 'low' ? 60 : 88;
    const terrainGeo = new THREE.PlaneGeometry(3400, 3400, terrainSegs, terrainSegs);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position;
    const tColors = new Float32Array(tPos.count * 3);
    const cVerge = new THREE.Color(0x9ea87a); // lush roadside grass tint
    const cPaddy = new THREE.Color(0x889968); // irrigated Tamil Nadu green tint
    const cLaterite = new THREE.Color(0xb4947a); // dry ochre soil tint
    const cRidge = new THREE.Color(0x6e7366); // muted distant hill scrub
    const cMix = new THREE.Color();

    for (let i = 0; i < tPos.count; i++) {
      const vx = tPos.getX(i);
      const vz = tPos.getZ(i);
      const vy = terrainHeightAt(vx, vz);
      tPos.setY(i, vy);

      const d = distToRoadXZ(vx, vz);
      const patch = fbm2D(vx * 0.008 + 7, vz * 0.008 - 11, 2);
      if (d < 42) {
        cMix.copy(cVerge).lerp(cLaterite, THREE.MathUtils.clamp((d - 16) / 36, 0, 0.35));
      } else if (vy > 6) {
        const ridgeBlend = THREE.MathUtils.smoothstep(vy, 6, 38);
        cMix.copy(cPaddy).lerp(cLaterite, patch * 0.45).lerp(cRidge, ridgeBlend * 0.78);
      } else {
        cMix.copy(cPaddy).lerp(cLaterite, THREE.MathUtils.smoothstep(patch, 0.34, 0.72));
      }
      tColors[i * 3] = cMix.r;
      tColors[i * 3 + 1] = cMix.g;
      tColors[i * 3 + 2] = cMix.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(tColors, 3));
    terrainGeo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      map: terrainPBR.map,
      normalMap: terrainPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.02,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.receiveShadow = true;
    scene.add(terrain);
    geometries.push(terrainGeo);
    materials.push(terrainMat);

    // 1. Sloped compacted laterite embankment & concrete toe drainage channels
    const embankmentGeo = buildSweptProfileGeometry(
      roadCurve,
      [
        { x: -(roadHalfWidth + 6.8), y: -0.55, u: 0 },
        { x: -(roadHalfWidth + 5.2), y: -0.45, u: 0.1 },
        { x: -(roadHalfWidth + 3.4), y: -0.04, u: 0.2 },
        { x: -(roadHalfWidth + 1.0), y: 0.12, u: 0.3 },
        { x: roadHalfWidth + 1.0, y: 0.12, u: 0.7 },
        { x: roadHalfWidth + 3.4, y: -0.04, u: 0.8 },
        { x: roadHalfWidth + 5.2, y: -0.45, u: 0.9 },
        { x: roadHalfWidth + 6.8, y: -0.55, u: 1 },
      ],
      160,
      0,
      1,
      18
    );
    const embankmentMat = new THREE.MeshStandardMaterial({
      color: 0x7a6a58,
      normalMap: terrainPBR.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.95,
      metalness: 0.02,
    });
    const embankment = new THREE.Mesh(embankmentGeo, embankmentMat);
    embankment.receiveShadow = true;
    scene.add(embankment);
    geometries.push(embankmentGeo);
    materials.push(embankmentMat);

    // Concrete storm-water drainage curbs lining both embankment edges
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x8e9396, roughness: 0.88, metalness: 0.05 });
    materials.push(curbMat);
    for (const side of [-1, 1]) {
      const pts = [
        { x: side * (roadHalfWidth + 0.05), y: 0.12, u: 0 },
        { x: side * (roadHalfWidth + 0.05), y: 0.32, u: 0.4 },
        { x: side * (roadHalfWidth + 0.42), y: 0.32, u: 0.7 },
        { x: side * (roadHalfWidth + 0.48), y: 0.04, u: 1 },
      ];
      if (side === -1) pts.reverse();
      const curbGeo = buildSweptProfileGeometry(roadCurve, pts, 150, 0, 1, 14);
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.receiveShadow = true;
      scene.add(curb);
      geometries.push(curbGeo);
    }

    // Concrete box-culvert drainage headwalls at two corridor intervals
    const culvertMat = new THREE.MeshStandardMaterial({ color: 0x9b988e, roughness: 0.92, metalness: 0.03 });
    const culvertDarkMat = new THREE.MeshStandardMaterial({ color: 0x262925, roughness: 0.96, metalness: 0.02 });
    const culvertStripeMat = new THREE.MeshStandardMaterial({ color: 0xc5a052, roughness: 0.72, metalness: 0.05 });
    const headwallGeo = new THREE.BoxGeometry(1.1, 1.35, 6.2);
    const openingGeo = new THREE.BoxGeometry(0.45, 0.85, 2.2);
    const wingGeo = new THREE.BoxGeometry(2.1, 0.95, 0.35);
    const postGeo = new THREE.BoxGeometry(0.16, 1.05, 0.16);
    materials.push(culvertMat, culvertDarkMat, culvertStripeMat);
    geometries.push(headwallGeo, openingGeo, wingGeo, postGeo);

    [0.29, 0.71].forEach((tCulv) => {
      roadCurve.getPointAt(tCulv, _pos);
      roadCurve.getTangentAt(tCulv, _tan).setY(0).normalize();
      _right.crossVectors(_tan, _up).normalize();
      const yaw = Math.atan2(_tan.x, _tan.z);
      for (const side of [-1, 1]) {
        const g = new THREE.Group();
        const wall = new THREE.Mesh(headwallGeo, culvertMat);
        wall.position.y = -0.35;
        wall.castShadow = renderer.shadowMap.enabled;
        wall.receiveShadow = true;
        const opening = new THREE.Mesh(openingGeo, culvertDarkMat);
        opening.position.set(side * 0.38, -0.58, 0);
        const wing1 = new THREE.Mesh(wingGeo, culvertMat);
        wing1.position.set(side * 0.9, -0.5, 3.0);
        wing1.rotation.y = side * 0.35;
        const wing2 = new THREE.Mesh(wingGeo, culvertMat);
        wing2.position.set(side * 0.9, -0.5, -3.0);
        wing2.rotation.y = -side * 0.35;
        // Hazard marker posts flanking culvert headwall
        const p1 = new THREE.Mesh(postGeo, culvertStripeMat);
        p1.position.set(0, 0.75, 2.65);
        const p2 = new THREE.Mesh(postGeo, culvertStripeMat);
        p2.position.set(0, 0.75, -2.65);
        g.add(wall, opening, wing1, wing2, p1, p2);
        const cx = _pos.x + _right.x * (side * (roadHalfWidth + 1.55));
        const cz = _pos.z + _right.z * (side * (roadHalfWidth + 1.55));
        g.position.set(cx, 0.08, cz);
        g.rotation.y = yaw;
        scene.add(g);
      }
    });

    // 2. Crowned 4-lane bituminous concrete highway deck with albedo + normalMap + roughnessMap
    const roadGeo = buildRoadRibbonGeometry(roadCurve, roadHalfWidth, 200, 0.14);
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltPBR.map,
      normalMap: asphaltPBR.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: asphaltPBR.roughnessMap,
      roughness: 0.94,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);
    geometries.push(roadGeo);
    materials.push(roadMat);

    // 3. Sculpted tapered New Jersey concrete median barrier (true flared profile!)
    const medianGeo = buildSweptProfileGeometry(
      roadCurve,
      [
        { x: -0.5, y: 0.22, u: 0.0 },
        { x: -0.44, y: 0.48, u: 0.22 },
        { x: -0.22, y: 1.08, u: 0.48 },
        { x: 0.22, y: 1.08, u: 0.52 },
        { x: 0.44, y: 0.48, u: 0.78 },
        { x: 0.5, y: 0.22, u: 1.0 },
      ],
      160,
      0,
      1,
      10
    );
    const medianMat = new THREE.MeshStandardMaterial({
      map: barrierPBR.map,
      normalMap: barrierPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.88,
      metalness: 0.06,
    });
    const medianMesh = new THREE.Mesh(medianGeo, medianMat);
    medianMesh.castShadow = renderer.shadowMap.enabled;
    medianMesh.receiveShadow = true;
    scene.add(medianMesh);
    geometries.push(medianGeo);
    materials.push(medianMat);

    // 4. Corrugated galvanized steel W-beam guardrails + instanced I-beam posts & delineators
    const railMat = new THREE.MeshStandardMaterial({ color: 0xb6bec6, roughness: 0.34, metalness: 0.8, side: THREE.DoubleSide });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x626b74, roughness: 0.54, metalness: 0.68 });
    const reflAmberMat = new THREE.MeshBasicMaterial({ color: 0xf0ad2e });
    materials.push(railMat, postMat, reflAmberMat);

    for (const side of [-1, 1]) {
      const s = side * (roadHalfWidth + 0.62);
      const wBeamGeo = buildSweptProfileGeometry(
        roadCurve,
        [
          { x: s - side * 0.06, y: 0.54, u: 0 },
          { x: s + side * 0.06, y: 0.64, u: 0.25 },
          { x: s - side * 0.02, y: 0.72, u: 0.5 },
          { x: s + side * 0.06, y: 0.80, u: 0.75 },
          { x: s - side * 0.06, y: 0.90, u: 1 },
        ],
        130,
        0,
        1,
        8
      );
      const beam = new THREE.Mesh(wBeamGeo, railMat);
      beam.castShadow = renderer.shadowMap.enabled;
      scene.add(beam);
      geometries.push(wBeamGeo);
    }

    const railPostCount = Math.max(4, Math.floor(totalLenM / 7.5));
    const railPostGeo = new THREE.BoxGeometry(0.11, 0.82, 0.14);
    const tabGeo = new THREE.BoxGeometry(0.06, 0.14, 0.08);
    const railPosts = new THREE.InstancedMesh(railPostGeo, postMat, railPostCount * 2);
    const delineators = new THREE.InstancedMesh(tabGeo, reflAmberMat, railPostCount * 2);
    geometries.push(railPostGeo, tabGeo);

    let rpIdx = 0;
    for (let i = 0; i < railPostCount; i++) {
      const t = (i + 0.5) / railPostCount;
      roadCurve.getPointAt(t, _pos);
      roadCurve.getTangentAt(t, _tan).setY(0).normalize();
      _right.crossVectors(_tan, _up).normalize();
      const angleY = Math.atan2(_tan.x, _tan.z);
      for (const side of [-1, 1]) {
        const px = _pos.x + _right.x * side * (roadHalfWidth + 0.74);
        const pz = _pos.z + _right.z * side * (roadHalfWidth + 0.74);
        _dummy.position.set(px, 0.48, pz);
        _dummy.rotation.set(0, angleY, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        railPosts.setMatrixAt(rpIdx, _dummy.matrix);

        _dummy.position.set(px, 0.98, pz);
        _dummy.updateMatrix();
        delineators.setMatrixAt(rpIdx, _dummy.matrix);
        rpIdx++;
      }
    }
    railPosts.computeBoundingSphere();
    delineators.computeBoundingSphere();
    scene.add(railPosts, delineators);

    // 5. Instanced retroreflective cat's-eye road studs along dashed lane dividers
    const studCount = Math.floor(totalLenM / 18);
    const studGeo = new THREE.BoxGeometry(0.14, 0.045, 0.18);
    const studMat = new THREE.MeshBasicMaterial({ color: 0xffe4a1 });
    const studs = new THREE.InstancedMesh(studGeo, studMat, studCount * 2);
    geometries.push(studGeo);
    materials.push(studMat);
    let stIdx = 0;
    for (let i = 0; i < studCount; i++) {
      const t = (i + 0.5) / studCount;
      roadCurve.getPointAt(t, _pos);
      roadCurve.getTangentAt(t, _tan).setY(0).normalize();
      _right.crossVectors(_tan, _up).normalize();
      const angleY = Math.atan2(_tan.x, _tan.z);
      for (const lat of [-4.95, 4.95]) {
        _dummy.position.set(_pos.x + _right.x * lat, 0.22, _pos.z + _right.z * lat);
        _dummy.rotation.set(0, angleY, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        studs.setMatrixAt(stIdx++, _dummy.matrix);
      }
    }
    studs.computeBoundingSphere();
    scene.add(studs);

    // 6. Sculpted Indian NH 32 milestone stones with painted km face
    const kmStoneCount = Math.max(1, Math.floor(totalLenM / 190));
    const stoneBodyGeo = new THREE.BoxGeometry(0.62, 1.02, 0.24);
    const stoneCapGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.24, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2);
    const stoneMat = new THREE.MeshStandardMaterial({ map: milestoneTex, roughness: 0.88, metalness: 0.04 });
    const stoneCapMat = new THREE.MeshStandardMaterial({ color: 0xd9a429, roughness: 0.78, metalness: 0.06 });
    const stones = new THREE.InstancedMesh(stoneBodyGeo, stoneMat, kmStoneCount);
    const stoneCaps = new THREE.InstancedMesh(stoneCapGeo, stoneCapMat, kmStoneCount);
    geometries.push(stoneBodyGeo, stoneCapGeo);
    materials.push(stoneMat, stoneCapMat);
    for (let i = 0; i < kmStoneCount; i++) {
      const t = (i + 0.5) / kmStoneCount;
      roadCurve.getPointAt(t, _pos);
      roadCurve.getTangentAt(t, _tan).setY(0).normalize();
      _right.crossVectors(_tan, _up).normalize();
      const angleY = Math.atan2(_tan.x, _tan.z);
      const sx = _pos.x - _right.x * (roadHalfWidth + 2.5);
      const sz = _pos.z - _right.z * (roadHalfWidth + 2.5);
      _dummy.position.set(sx, 0.56, sz);
      _dummy.rotation.set(0, angleY, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      stones.setMatrixAt(i, _dummy.matrix);
      _dummy.position.set(sx, 1.07, sz);
      _dummy.updateMatrix();
      stoneCaps.setMatrixAt(i, _dummy.matrix);
    }
    stones.computeBoundingSphere();
    stoneCaps.computeBoundingSphere();
    scene.add(stones, stoneCaps);

    // 7. Curved cobra-head galvanized LED streetlight poles along median
    const lampCount = Math.max(2, Math.floor(totalLenM / 42));
    const poleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 7.6, 0),
      new THREE.Vector3(0.45, 9.0, 0),
      new THREE.Vector3(1.85, 9.45, 0),
    ]);
    const armGeo = new THREE.TubeGeometry(poleCurve, 12, 0.085, 6, false);
    const armMirrorGeo = armGeo.clone().rotateY(Math.PI);
    const plinthGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.65, 8);
    const headGeo = new THREE.BoxGeometry(0.75, 0.14, 0.32);
    const lensGeo = new THREE.BoxGeometry(0.55, 0.06, 0.22);

    const galvMat = new THREE.MeshStandardMaterial({ color: 0xaab4be, roughness: 0.34, metalness: 0.85 });
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x8f9498, roughness: 0.9, metalness: 0.04 });
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xfff0cc });
    materials.push(galvMat, plinthMat, lensMat);
    geometries.push(armGeo, armMirrorGeo, plinthGeo, headGeo, lensGeo);

    const armsR = new THREE.InstancedMesh(armGeo, galvMat, lampCount);
    const armsL = new THREE.InstancedMesh(armMirrorGeo, galvMat, lampCount);
    const plinths = new THREE.InstancedMesh(plinthGeo, plinthMat, lampCount);
    const headsL = new THREE.InstancedMesh(headGeo, galvMat, lampCount);
    const headsR = new THREE.InstancedMesh(headGeo, galvMat, lampCount);
    const lensesL = new THREE.InstancedMesh(lensGeo, lensMat, lampCount);
    const lensesR = new THREE.InstancedMesh(lensGeo, lensMat, lampCount);

    for (let i = 0; i < lampCount; i++) {
      const t = (i + 0.5) / lampCount;
      roadCurve.getPointAt(t, _pos);
      roadCurve.getTangentAt(t, _tan).setY(0).normalize();
      _right.crossVectors(_tan, _up).normalize();
      const angleY = Math.atan2(_tan.x, _tan.z);

      _dummy.position.set(_pos.x, 0.9, _pos.z);
      _dummy.rotation.set(0, angleY, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      plinths.setMatrixAt(i, _dummy.matrix);
      armsR.setMatrixAt(i, _dummy.matrix);
      armsL.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(_pos.x + _right.x * 1.95, 10.35, _pos.z + _right.z * 1.95);
      _dummy.updateMatrix();
      headsR.setMatrixAt(i, _dummy.matrix);
      _dummy.position.y -= 0.08;
      _dummy.updateMatrix();
      lensesR.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(_pos.x - _right.x * 1.95, 10.35, _pos.z - _right.z * 1.95);
      _dummy.updateMatrix();
      headsL.setMatrixAt(i, _dummy.matrix);
      _dummy.position.y -= 0.08;
      _dummy.updateMatrix();
      lensesL.setMatrixAt(i, _dummy.matrix);
    }
    armsR.castShadow = renderer.shadowMap.enabled;
    armsL.castShadow = renderer.shadowMap.enabled;
    [plinths, armsR, armsL, headsL, headsR, lensesL, lensesR].forEach((m) => {
      m.computeBoundingSphere();
      scene.add(m);
    });

    // 8. Overhead NH 32 Steel Truss Highway Direction Gantries (iconic real-highway anchor!)
    const gantryPositions = totalLenM > 700 ? [0.22, 0.68] : [0.46];
    const gantrySteelMat = new THREE.MeshStandardMaterial({ color: 0x8e99a4, roughness: 0.36, metalness: 0.82 });
    const gantryBackMat = new THREE.MeshStandardMaterial({ color: 0x454f59, roughness: 0.68, metalness: 0.45 });
    materials.push(gantrySteelMat, gantryBackMat);
    const colGeo = new THREE.CylinderGeometry(0.24, 0.3, 8.6, 8);
    const beamGeo = new THREE.BoxGeometry(roadHalfWidth * 2 + 4.4, 0.68, 0.52);
    const boardGeo = new THREE.BoxGeometry(10.8, 3.25, 0.16);
    geometries.push(colGeo, beamGeo, boardGeo);

    gantryPositions.forEach((gt) => {
      roadCurve.getPointAt(gt, _pos);
      roadCurve.getTangentAt(gt, _tan).setY(0).normalize();
      const angleY = Math.atan2(_tan.x, _tan.z);

      const gGroup = new THREE.Group();
      const colL = new THREE.Mesh(colGeo, gantrySteelMat);
      colL.position.set(-(roadHalfWidth + 1.8), 4.1, 0);
      const colR = new THREE.Mesh(colGeo, gantrySteelMat);
      colR.position.set(roadHalfWidth + 1.8, 4.1, 0);
      const topBeam = new THREE.Mesh(beamGeo, gantrySteelMat);
      topBeam.position.set(0, 8.15, 0);
      const lowBeam = new THREE.Mesh(beamGeo, gantrySteelMat);
      lowBeam.position.set(0, 7.25, 0);
      colL.castShadow = renderer.shadowMap.enabled;
      colR.castShadow = renderer.shadowMap.enabled;
      topBeam.castShadow = renderer.shadowMap.enabled;

      const sTex = createGantrySignTexture(
        windowData.centerSeg.locality,
        formatChainage(windowData.centerSeg),
        maxAniso
      );
      textures.push(sTex);
      const signFaceMat = new THREE.MeshStandardMaterial({ map: sTex, roughness: 0.42, metalness: 0.12 });
      materials.push(signFaceMat);
      const signMats = [
        gantryBackMat,
        gantryBackMat,
        gantryBackMat,
        gantryBackMat,
        signFaceMat,
        gantryBackMat,
      ];
      // Left-hand traffic: boardL (-X) faces -Z (oncoming +tan traffic); boardR (+X) faces +Z (oncoming -tan traffic)
      const boardL = new THREE.Mesh(boardGeo, signMats);
      boardL.position.set(-5.2, 7.9, -0.34);
      boardL.rotation.y = Math.PI;
      const boardR = new THREE.Mesh(boardGeo, signMats);
      boardR.position.set(5.2, 7.9, 0.34);

      gGroup.add(colL, colR, topBeam, lowBeam, boardL, boardR);
      gGroup.position.set(_pos.x, 0, _pos.z);
      gGroup.rotation.y = angleY;
      scene.add(gGroup);
    });

    // 9. Concrete utility power poles along rural corridor outer edge
    const utilCount = Math.floor(totalLenM / 55);
    const utilPoleGeo = new THREE.BoxGeometry(0.22, 8.4, 0.22);
    const utilArmGeo = new THREE.BoxGeometry(2.1, 0.14, 0.14);
    const utilMat = new THREE.MeshStandardMaterial({ color: 0xa2a09a, roughness: 0.9, metalness: 0.04 });
    const utilPoles = new THREE.InstancedMesh(utilPoleGeo, utilMat, utilCount);
    const utilArms = new THREE.InstancedMesh(utilArmGeo, utilMat, utilCount);
    geometries.push(utilPoleGeo, utilArmGeo);
    materials.push(utilMat);

    const poleTopsL: THREE.Vector3[] = [];
    const poleTopsR: THREE.Vector3[] = [];
    for (let i = 0; i < utilCount; i++) {
      const t = (i + 0.3) / utilCount;
      roadCurve.getPointAt(t, _pos);
      roadCurve.getTangentAt(t, _tan).setY(0).normalize();
      _right.crossVectors(_tan, _up).normalize();
      const angleY = Math.atan2(_tan.x, _tan.z);
      const ux = _pos.x + _right.x * (roadHalfWidth + 8.6);
      const uz = _pos.z + _right.z * (roadHalfWidth + 8.6);
      const uy = terrainHeightAt(ux, uz);
      _dummy.position.set(ux, uy + 4.1, uz);
      _dummy.rotation.set(0, angleY, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      utilPoles.setMatrixAt(i, _dummy.matrix);
      _dummy.position.set(ux, uy + 7.55, uz);
      _dummy.updateMatrix();
      utilArms.setMatrixAt(i, _dummy.matrix);

      poleTopsL.push(new THREE.Vector3(ux - _right.x * 0.85, uy + 7.62, uz - _right.z * 0.85));
      poleTopsR.push(new THREE.Vector3(ux + _right.x * 0.85, uy + 7.62, uz + _right.z * 0.85));
    }
    utilPoles.computeBoundingSphere();
    utilArms.computeBoundingSphere();
    scene.add(utilPoles, utilArms);

    // Sagging catenary overhead utility power lines between consecutive poles (2 draw calls total)
    if (utilCount >= 2) {
      const wireMat = new THREE.LineBasicMaterial({ color: 0x353c42, transparent: true, opacity: 0.7 });
      materials.push(wireMat);
      [poleTopsL, poleTopsR].forEach((tops) => {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < tops.length - 1; i++) {
          const a = tops[i];
          const b = tops[i + 1];
          const subSegs = 6;
          for (let s = 0; s <= subSegs; s++) {
            const f = s / subSegs;
            const sag = Math.sin(f * Math.PI) * 0.65;
            pts.push(
              new THREE.Vector3(
                THREE.MathUtils.lerp(a.x, b.x, f),
                THREE.MathUtils.lerp(a.y, b.y, f) - sag,
                THREE.MathUtils.lerp(a.z, b.z, f)
              )
            );
          }
        }
        const wireGeo = new THREE.BufferGeometry().setFromPoints(pts);
        geometries.push(wireGeo);
        scene.add(new THREE.Line(wireGeo, wireMat));
      });
    }

    // 9b. Authentic Indian NH 32 median oleander / hedge planters along concrete barrier
    const medianPlantCount = Math.max(4, Math.floor(totalLenM / 13));
    const mpGeo = new THREE.DodecahedronGeometry(0.55, 0);
    const mpMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    const medianPlants = new THREE.InstancedMesh(mpGeo, mpMat, medianPlantCount);
    const mpColor = new THREE.Color();
    for (let i = 0; i < medianPlantCount; i++) {
      const t = (i + 0.5) / medianPlantCount;
      roadCurve.getPointAt(t, _pos);
      roadCurve.getTangentAt(t, _tan).setY(0).normalize();
      const angleY = Math.atan2(_tan.x, _tan.z);
      const scaleY = 0.72 + (i % 3) * 0.14;
      _dummy.position.set(_pos.x, 1.28, _pos.z);
      _dummy.rotation.set(0, angleY + i * 0.7, 0);
      _dummy.scale.set(0.75, scaleY, 1.45);
      _dummy.updateMatrix();
      medianPlants.setMatrixAt(i, _dummy.matrix);
      // Mix deep oleander green with occasional muted magenta-pink blossom accents
      if (i % 5 === 0) mpColor.setHex(0x8e5d6a);
      else mpColor.setHSL(0.28 + ((i * 7) % 5) * 0.012, 0.34, 0.28 + ((i * 3) % 4) * 0.03);
      medianPlants.setColorAt(i, mpColor);
    }
    medianPlants.computeBoundingSphere();
    if (medianPlants.instanceColor) medianPlants.instanceColor.needsUpdate = true;
    geometries.push(mpGeo);
    materials.push(mpMat);
    scene.add(medianPlants);

    // 10. Risk overlay group — sleek, matte civil-engineering survey strips & station pins
    const riskGroup = new THREE.Group();
    riskGroup.visible = show3DRiskMarkers;
    riskGroupRef.current = riskGroup;
    scene.add(riskGroup);

    const annotationsGroup = new THREE.Group();
    annotationsGroup.visible = show3DAnnotations;
    annotationsGroupRef.current = annotationsGroup;
    scene.add(annotationsGroup);

    const pickables: THREE.Mesh[] = [];
    const segCount = windowData.segments.length;
    let centerT = 0.5;
    const zebraMat = new THREE.MeshBasicMaterial({ color: 0xedeff0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const zebraGeo = new THREE.BoxGeometry(1.0, 0.03, 3.2);
    materials.push(zebraMat);
    geometries.push(zebraGeo);

    const riskStripEntries: Array<{
      segmentId: string;
      baseLevel: RoadSegment['assessment']['riskLevel'];
      baseColor: string;
      mat: THREE.MeshStandardMaterial;
      isSelected: boolean;
      meshes: THREE.Mesh[];
    }> = [];

    windowData.segments.forEach((seg: RoadSegment, idx: number) => {
      const t0 = idx / segCount;
      const t1 = (idx + 1) / segCount;
      const tMid = (t0 + t1) / 2;
      const isSelected = seg.id === windowData.centerSeg.id;
      if (isSelected) centerT = tMid;

      const colorHex = RISK_COLORS[seg.assessment.riskLevel];
      const stripMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.72,
        metalness: 0.08,
        transparent: true,
        opacity: isSelected ? 0.92 : 0.68,
      });
      materials.push(stripMat);

      const stripMeshes: THREE.Mesh[] = [];
      for (const side of [-1, 1]) {
        const sGeo = buildOffsetStripGeometry(
          roadCurve,
          side * (roadHalfWidth + 1.35),
          isSelected ? 0.92 : 0.48,
          isSelected ? 0.14 : 0.06,
          t0,
          t1,
          12,
          0.14
        );
        const sm = new THREE.Mesh(sGeo, stripMat);
        riskGroup.add(sm);
        stripMeshes.push(sm);
        geometries.push(sGeo);
      }
      riskStripEntries.push({
        segmentId: seg.id,
        baseLevel: seg.assessment.riskLevel,
        baseColor: colorHex,
        mat: stripMat,
        isSelected,
        meshes: stripMeshes,
      });

      if (isSelected) {
        const deckGeo = buildOffsetStripGeometry(roadCurve, 0, roadHalfWidth * 1.98, 0.025, t0, t1, 16, 0.23);
        const deckMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
        });
        riskGroup.add(new THREE.Mesh(deckGeo, deckMat));
        geometries.push(deckGeo);
        materials.push(deckMat);
      }

      const midPt = roadCurve.getPointAt(tMid);
      const midTan = roadCurve.getTangentAt(tMid).setY(0).normalize();
      const midRight = new THREE.Vector3().crossVectors(midTan, _up).normalize();
      const midAngleY = Math.atan2(midTan.x, midTan.z);

      // Clickable invisible proxy covering each 100 m segment
      const hitGeo = new THREE.BoxGeometry(roadHalfWidth * 2.25, 2.6, totalLenM / segCount);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.set(midPt.x, 1.2, midPt.z);
      hitMesh.lookAt(midPt.x + midTan.x, 1.2, midPt.z + midTan.z);
      hitMesh.userData = { segmentId: seg.id };
      scene.add(hitMesh);
      pickables.push(hitMesh);
      geometries.push(hitGeo);
      materials.push(hitMat);

      // Thermoplastic zebra crossings at mapped school / bus-stop conflict nodes
      if ((seg.features.schoolsWithin250m ?? 0) > 0 || (seg.features.busStopsWithin150m ?? 0) > 0) {
        for (let zOff = -9; zOff <= 9; zOff += 1.9) {
          if (Math.abs(zOff) < 1.2) continue;
          const stripe = new THREE.Mesh(zebraGeo, zebraMat);
          stripe.position.set(midPt.x + midRight.x * zOff, 0.225, midPt.z + midRight.z * zOff);
          stripe.rotation.y = midAngleY;
          scene.add(stripe);
        }
      }

      // Detailed roadside steel & polycarbonate bus shelter
      if ((seg.features.busStopsWithin150m ?? 0) > 0) {
        const side = idx % 2 === 0 ? 1 : -1;
        const bx = midPt.x + midRight.x * side * (roadHalfWidth + 4.4);
        const bz = midPt.z + midRight.z * side * (roadHalfWidth + 4.4);
        const stopGroup = new THREE.Group();
        const postGeoS = new THREE.CylinderGeometry(0.08, 0.08, 2.6, 6);
        const benchGeo = new THREE.BoxGeometry(0.55, 0.1, 4.6);
        const roofGeo = new THREE.BoxGeometry(2.6, 0.14, 6.2);
        const backGeo = new THREE.BoxGeometry(0.14, 2.1, 5.8);
        const roofMat = new THREE.MeshStandardMaterial({ color: 0x2f6fa3, roughness: 0.38, metalness: 0.4 });
        const benchMat = new THREE.MeshStandardMaterial({ color: 0x7c8691, roughness: 0.6, metalness: 0.5 });
        geometries.push(postGeoS, benchGeo, roofGeo, backGeo);
        materials.push(roofMat, benchMat);

        for (const pz of [-2.4, 2.4]) {
          const pMesh = new THREE.Mesh(postGeoS, galvMat);
          pMesh.position.set(side * 0.9, 1.3, pz);
          stopGroup.add(pMesh);
        }
        const back = new THREE.Mesh(backGeo, benchMat);
        back.position.set(side * 0.95, 1.35, 0);
        const bench = new THREE.Mesh(benchGeo, benchMat);
        bench.position.set(side * 0.35, 0.52, 0);
        const roof = new THREE.Mesh(roofGeo, roofMat);
        roof.position.set(0, 2.65, 0);
        roof.rotation.z = side * 0.08;
        roof.castShadow = renderer.shadowMap.enabled;
        stopGroup.add(back, bench, roof);
        stopGroup.position.set(bx, -0.22, bz);
        stopGroup.lookAt(bx + midTan.x, -0.22, bz + midTan.z);
        scene.add(stopGroup);
      }

      // Subtle architectural survey pin for selected & critical segments
      if (isSelected || seg.assessment.riskLevel === 'CRITICAL') {
        const pinX = midPt.x + midRight.x * (roadHalfWidth + 2.4);
        const pinZ = midPt.z + midRight.z * (roadHalfWidth + 2.4);
        const pinStemGeo = new THREE.CylinderGeometry(0.08, 0.08, isSelected ? 7.6 : 5.0, 6);
        const pinStemMat = new THREE.MeshStandardMaterial({ color: 0x5c6874, roughness: 0.35, metalness: 0.72 });
        const capGeo = new THREE.OctahedronGeometry(isSelected ? 0.95 : 0.65, 0);
        const capMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.42, metalness: 0.28 });
        const pinStem = new THREE.Mesh(pinStemGeo, pinStemMat);
        pinStem.position.set(pinX, (isSelected ? 7.6 : 5.0) / 2, pinZ);
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.set(pinX, isSelected ? 8.0 : 5.3, pinZ);
        riskGroup.add(pinStem, cap);
        geometries.push(pinStemGeo, capGeo);
        materials.push(pinStemMat, capMat);
      }

      // Crisp engineering callout sprite
      if (isSelected || (seg.assessment.riskLevel === 'CRITICAL' && idx % 2 === 0)) {
        const scoreStr = seg.assessment.overallScore !== null ? seg.assessment.overallScore.toFixed(1) : 'N/A';
        const c = document.createElement('canvas');
        c.width = 272;
        c.height = 88;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = isSelected ? 'rgba(36, 40, 33, 0.95)' : 'rgba(47, 52, 45, 0.92)';
        ctx.strokeStyle = isSelected ? colorHex : '#C8C0B0';
        ctx.lineWidth = isSelected ? 3 : 2;
        ctx.beginPath();
        ctx.roundRect(6, 6, 260, 76, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = colorHex;
        ctx.font = '600 26px "IBM Plex Mono", monospace';
        ctx.fillText(scoreStr, 20, 44);
        ctx.fillStyle = '#5B423B';
        ctx.font = '500 16px "IBM Plex Sans", sans-serif';
        ctx.fillText(isSelected ? seg.id : RISK_LABELS[seg.assessment.riskLevel], 20, 68);
        ctx.fillStyle = '#261410';
        ctx.font = '500 15px "IBM Plex Mono", monospace';
        ctx.fillText(formatChainage(seg), 160, 42);

        const sTex = new THREE.CanvasTexture(c);
        sTex.colorSpace = THREE.SRGBColorSpace;
        const sMat = new THREE.SpriteMaterial({ map: sTex, transparent: true, depthTest: false });
        const sprite = new THREE.Sprite(sMat);
        sprite.scale.set(isSelected ? 17.5 : 12.2, isSelected ? 5.6 : 4.0, 1);
        sprite.position.set(midPt.x, isSelected ? 12.6 : 8.6, midPt.z);
        annotationsGroup.add(sprite);
        textures.push(sTex);
        materials.push(sMat);
      }
    });

    // 11. Roadside Buildings (3 paired PBR facade sets + parapets + rooftop tanks & mumty rooms)
    const buildingsGroup = new THREE.Group();
    buildingsGroup.visible = show3DBuildings;
    buildingsGroupRef.current = buildingsGroup;
    scene.add(buildingsGroup);

    const makeWallMat = (pbr: { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }) =>
      new THREE.MeshStandardMaterial({
        map: pbr.map,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: pbr.roughnessMap,
        roughness: 0.92,
        metalness: 0.08,
      });
    const commMat = makeWallMat(facadeSet.commercial);
    const resMat = makeWallMat(facadeSet.residential);
    const resWarmMat = resMat.clone();
    resWarmMat.color.setHex(0xe8dac8);
    const instMat = makeWallMat(facadeSet.institutional);
    const roofSlabMat = new THREE.MeshStandardMaterial({ color: 0x7a766e, roughness: 0.92, metalness: 0.04 });
    const terracottaRoofMat = new THREE.MeshStandardMaterial({ color: 0x8d4c36, roughness: 0.88, metalness: 0.05 });
    const awningBlueMat = new THREE.MeshStandardMaterial({ color: 0x2a6186, roughness: 0.45, metalness: 0.25 });
    const awningRustMat = new THREE.MeshStandardMaterial({ color: 0x8a4836, roughness: 0.5, metalness: 0.2 });
    const tankMat = new THREE.MeshStandardMaterial({ color: 0x2a2f34, roughness: 0.55, metalness: 0.1 });
    const tankBlueMat = new THREE.MeshStandardMaterial({ color: 0x2b6fa0, roughness: 0.48, metalness: 0.15 });
    const bldShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    materials.push(
      commMat,
      resMat,
      resWarmMat,
      instMat,
      roofSlabMat,
      terracottaRoofMat,
      awningBlueMat,
      awningRustMat,
      tankMat,
      tankBlueMat,
      bldShadowMat
    );

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const tankGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.35, 10);
    const pitchedRoofGeo = new THREE.ConeGeometry(0.76, 1, 4).rotateY(Math.PI / 4);
    const bldShadowPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    geometries.push(unitBox, tankGeo, pitchedRoofGeo, bldShadowPlane);

    const localBuildings = corridor.buildings.filter((b) => {
      const l = lonLatToLocalMeters(b.centroid[0], b.centroid[1], origin[0], origin[1]);
      return Math.hypot(l.east, l.north) < totalLenM * 0.56;
    });
    const maxBuildings = qualityPreset === 'low' ? 70 : qualityPreset === 'balanced' ? 125 : 200;

    localBuildings.slice(0, maxBuildings).forEach((b, i) => {
      const lc = lonLatToLocalMeters(b.centroid[0], b.centroid[1], origin[0], origin[1]);
      const bx = lc.east;
      const bz = -lc.north;
      const dist = distToRoadXZ(bx, bz);
      if (dist < roadHalfWidth + 10.5) return; // Keep clear of highway deck & drains
      const groundY = terrainHeightAt(bx, bz);
      const h = Math.max(4.2, Math.min(17.5, b.heightM));
      const w = 9 + (i % 5) * 2.4;
      const d = 8.5 + ((i * 3) % 5) * 1.9;
      const yaw = ((i * 37) % 100) * 0.015;

      const mat =
        b.type === 'institutional'
          ? instMat
          : b.type === 'commercial'
            ? commMat
            : i % 2 === 0
              ? resMat
              : resWarmMat;
      const bldGroup = new THREE.Group();
      bldGroup.position.set(bx, groundY, bz);
      bldGroup.rotation.y = yaw;

      // Grounded soft contact shadow footprint
      const sh = new THREE.Mesh(bldShadowPlane, bldShadowMat);
      sh.scale.set(w * 1.48, 1, d * 1.48);
      sh.position.y = 0.05;
      bldGroup.add(sh);

      const main = new THREE.Mesh(unitBox, mat);
      main.scale.set(w, h, d);
      main.position.y = h / 2;
      main.castShadow = renderer.shadowMap.enabled && i < 55;
      main.receiveShadow = true;
      bldGroup.add(main);

      // Architectural roof & facade differentiation
      if (b.type === 'residential' && h < 7.2 && i % 3 === 0) {
        // Rural South Indian pitched terracotta-tile roof
        const hip = new THREE.Mesh(pitchedRoofGeo, terracottaRoofMat);
        hip.scale.set(w * 1.06, 2.3, d * 1.06);
        hip.position.y = h + 1.15;
        bldGroup.add(hip);
      } else {
        // Flat concrete slab parapet rim
        const roof = new THREE.Mesh(unitBox, roofSlabMat);
        roof.scale.set(w + 0.45, 0.55, d + 0.45);
        roof.position.y = h + 0.25;
        bldGroup.add(roof);

        if (b.type === 'commercial') {
          // Cantilevered storefront awning canopy
          const awning = new THREE.Mesh(unitBox, i % 2 === 0 ? awningBlueMat : awningRustMat);
          awning.scale.set(w + 0.2, 0.16, 1.55);
          awning.position.set(0, 3.15, d / 2 + 0.72);
          awning.rotation.x = 0.18;
          bldGroup.add(awning);
        } else if (h >= 8.5) {
          // Balcony slab overhang on taller residential blocks
          const balcony = new THREE.Mesh(unitBox, roofSlabMat);
          balcony.scale.set(w * 0.58, 0.24, 1.1);
          balcony.position.set(0, h * 0.55, d / 2 + 0.5);
          bldGroup.add(balcony);
        }

        // Rooftop stairhead bulkhead (mumty) + overhead Sintex water tank
        if (i % 2 === 0) {
          const mumty = new THREE.Mesh(unitBox, roofSlabMat);
          mumty.scale.set(2.8, 2.3, 2.4);
          mumty.position.set(w * 0.2, h + 1.4, -d * 0.18);
          bldGroup.add(mumty);
        }
        if (i % 3 !== 0) {
          const tank = new THREE.Mesh(tankGeo, i % 4 === 0 ? tankBlueMat : tankMat);
          tank.position.set(-w * 0.24, h + 1.15, d * 0.16);
          bldGroup.add(tank);
        }
      }

      buildingsGroup.add(bldGroup);
    });

    // 12. Diverse Instanced South Indian Vegetation (Neem multi-lobe trees, Coconut palms, Shrubs & Granite rocks)
    const rng = createSeededRng(8842);
    const neemCount = qualityPreset === 'low' ? 95 : qualityPreset === 'balanced' ? 180 : 280;
    const palmCount = qualityPreset === 'low' ? 45 : qualityPreset === 'balanced' ? 85 : 140;
    const shrubCount = qualityPreset === 'low' ? 120 : qualityPreset === 'balanced' ? 220 : 340;
    const rockCount = qualityPreset === 'low' ? 35 : qualityPreset === 'balanced' ? 65 : 100;

    // Neem / Rain trees
    const neemTrunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 3.6, 7);
    const neemCrownGeo = createNeemCanopyGeometry();
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x5c4b3c, roughness: 0.96 });
    const neemLeafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, flatShading: true });
    const neemTrunks = new THREE.InstancedMesh(neemTrunkGeo, barkMat, neemCount);
    const neemCrowns = new THREE.InstancedMesh(neemCrownGeo, neemLeafMat, neemCount);

    // Coconut / Palmyra palms
    const palmTrunkGeo = createCurvedPalmTrunkGeometry();
    const palmCrownGeo = createPalmCrownGeometry();
    const palmBarkMat = new THREE.MeshStandardMaterial({ color: 0x6b5c4d, roughness: 0.96 });
    const palmLeafMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, palmBarkMat, palmCount);
    const palmCrowns = new THREE.InstancedMesh(palmCrownGeo, palmLeafMat, palmCount);

    // Roadside scrub shrubs
    const shrubGeo = new THREE.DodecahedronGeometry(0.95, 1);
    const shrubMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
    const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubCount);

    // Scattered granite outcrops / laterite boulders
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
    const rPos = rockGeo.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const f = 0.78 + noise2D(rPos.getX(i) * 2, rPos.getZ(i) * 2) * 0.42;
      rPos.setXYZ(i, rPos.getX(i) * f * 1.2, rPos.getY(i) * f * 0.68, rPos.getZ(i) * f);
    }
    rockGeo.computeVertexNormals();
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x7c7872, roughness: 0.94, metalness: 0.04, flatShading: true });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);

    const tint = new THREE.Color();
    for (let i = 0; i < neemCount; i++) {
      const t = (i * 0.6180339887) % 1;
      roadCurve.getPointAt(t, _pos);
      roadCurve.getTangentAt(t, _tan).setY(0).normalize();
      _right.crossVectors(_tan, _up).normalize();
      const side = i % 2 === 0 ? 1 : -1;
      const lateral = side * (16 + Math.pow(rng(), 0.85) * 145);
      const tx = _pos.x + _right.x * lateral;
      const tz = _pos.z + _right.z * lateral;
      const ty = terrainHeightAt(tx, tz);
      const s = 0.78 + rng() * 0.65;
      const yaw = rng() * Math.PI * 2;

      _dummy.position.set(tx, ty + 1.65 * s, tz);
      _dummy.rotation.set((rng() - 0.5) * 0.08, yaw, (rng() - 0.5) * 0.08);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      neemTrunks.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(tx, ty + 4.35 * s, tz);
      _dummy.scale.set(s * (0.95 + rng() * 0.25), s * (0.85 + rng() * 0.2), s * (0.95 + rng() * 0.25));
      _dummy.updateMatrix();
      neemCrowns.setMatrixAt(i, _dummy.matrix);

      tint.setHSL(0.24 + (rng() - 0.5) * 0.07, 0.32 + rng() * 0.14, 0.26 + rng() * 0.12);
      neemCrowns.setColorAt(i, tint);
    }

    for (let i = 0; i < palmCount; i++) {
      const t = (i * 0.381966 + 0.17) % 1;
      roadCurve.getPointAt(t, _pos);
      roadCurve.getTangentAt(t, _tan).setY(0).normalize();
      _right.crossVectors(_tan, _up).normalize();
      const side = i % 2 === 0 ? -1 : 1;
      const lateral = side * (19 + rng() * 120);
      const px = _pos.x + _right.x * lateral;
      const pz = _pos.z + _right.z * lateral;
      const py = terrainHeightAt(px, pz);
      const s = 0.8 + rng() * 0.52;
      const yaw = rng() * Math.PI * 2;

      _dummy.position.set(px, py - 0.1, pz);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      palmTrunks.setMatrixAt(i, _dummy.matrix);

      // Crown sits directly on the curved trunk tip (local offset [0.95, 8.6, 0.05])
      const tipX = px + (0.95 * Math.cos(yaw) + 0.05 * Math.sin(yaw)) * s;
      const tipZ = pz + (-0.95 * Math.sin(yaw) + 0.05 * Math.cos(yaw)) * s;
      _dummy.position.set(tipX, py + 8.45 * s, tipZ);
      _dummy.rotation.set(0, yaw + rng() * Math.PI, 0);
      _dummy.scale.set(s * 1.05, s, s * 1.05);
      _dummy.updateMatrix();
      palmCrowns.setMatrixAt(i, _dummy.matrix);

      tint.setHSL(0.25 + (rng() - 0.5) * 0.05, 0.36 + rng() * 0.12, 0.28 + rng() * 0.1);
      palmCrowns.setColorAt(i, tint);
    }

    for (let i = 0; i < shrubCount; i++) {
      const t = rng();
      roadCurve.getPointAt(t, _pos);
      roadCurve.getTangentAt(t, _tan).setY(0).normalize();
      _right.crossVectors(_tan, _up).normalize();
      const side = i % 2 === 0 ? 1 : -1;
      const lateral = side * (16.5 + Math.pow(rng(), 1.35) * 95);
      const sx = _pos.x + _right.x * lateral;
      const sz = _pos.z + _right.z * lateral;
      const sy = terrainHeightAt(sx, sz);
      const sc = 0.55 + rng() * 0.95;

      _dummy.position.set(sx, sy + 0.38 * sc, sz);
      _dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      _dummy.scale.set(sc * 1.3, sc * 0.65, sc * 1.15);
      _dummy.updateMatrix();
      shrubs.setMatrixAt(i, _dummy.matrix);

      tint.setHSL(0.22 + (rng() - 0.5) * 0.09, 0.28 + rng() * 0.14, 0.24 + rng() * 0.14);
      shrubs.setColorAt(i, tint);
    }

    for (let i = 0; i < rockCount; i++) {
      const t = rng();
      roadCurve.getPointAt(t, _pos);
      roadCurve.getTangentAt(t, _tan).setY(0).normalize();
      _right.crossVectors(_tan, _up).normalize();
      const side = i % 2 === 0 ? 1 : -1;
      const lateral = side * (22 + Math.pow(rng(), 0.7) * 185);
      const rx = _pos.x + _right.x * lateral;
      const rz = _pos.z + _right.z * lateral;
      const ry = terrainHeightAt(rx, rz);
      const sc = 0.65 + rng() * 2.2;
      _dummy.position.set(rx, ry + sc * 0.2, rz);
      _dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
      _dummy.scale.set(sc, sc * (0.65 + rng() * 0.5), sc);
      _dummy.updateMatrix();
      rocks.setMatrixAt(i, _dummy.matrix);
    }

    neemTrunks.castShadow = renderer.shadowMap.enabled;
    neemCrowns.castShadow = renderer.shadowMap.enabled;
    palmTrunks.castShadow = renderer.shadowMap.enabled;
    palmCrowns.castShadow = renderer.shadowMap.enabled;
    [neemTrunks, neemCrowns, palmTrunks, palmCrowns, shrubs, rocks].forEach((m) => {
      m.computeBoundingSphere();
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      scene.add(m);
    });
    geometries.push(neemTrunkGeo, neemCrownGeo, palmTrunkGeo, palmCrownGeo, shrubGeo, rockGeo);
    materials.push(barkMat, neemLeafMat, palmBarkMat, palmLeafMat, shrubMat, rockMat);

    // 13. Sculpted Clearcoat Multi-Part Vehicles (Indian Left-Hand Traffic with spinning wheels!)
    const sharedVehicles = createSharedVehicleAssets(contactShadowTex);
    geometries.push(...sharedVehicles.geometries);
    materials.push(...sharedVehicles.materials);

    const trafficUnits: TrafficUnit[] = [];
    const vehicleTotal = qualityPreset === 'low' ? 18 : qualityPreset === 'balanced' ? 30 : 44;
    const carPalette = [0xdfe4e8, 0x8d9aa7, 0x2c4a6b, 0x7c2f34, 0x3f464e, 0xc3b8a2, 0x2e5b4e];
    const kinds: VehicleKind[] = ['car', 'suv', 'car', 'bus', 'truck', 'bike', 'suv', 'car'];

    for (let i = 0; i < vehicleTotal; i++) {
      const direction: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const laneIdx = i % 2;
      const absOffset = laneIdx === 0 ? 3.25 : 7.0;
      // Indian left-hand traffic convention
      const laneOffset = direction === 1 ? -absOffset : absOffset;
      const kind = kinds[i % kinds.length];
      const baseColor =
        kind === 'bus' ? 0x1f5f8f : kind === 'truck' ? 0xb56d34 : carPalette[i % carPalette.length];

      const built = buildVehicleInstance(
        kind,
        baseColor,
        sharedVehicles,
        geometries,
        materials,
        renderer.shadowMap.enabled && i < 24
      );
      scene.add(built.group);

      const speedMps =
        kind === 'truck' ? 14 : kind === 'bus' ? 16.5 : kind === 'bike' ? 17.5 : 22 + (i % 4) * 2.5;
      trafficUnits.push({
        mesh: built.group,
        wheels: built.wheels,
        wheelRadius: built.wheelRadius,
        t: (i / vehicleTotal + (i % 3) * 0.025) % 1,
        speedNorm: speedMps / Math.max(totalLenM, 100),
        speedMps,
        laneOffset,
        direction,
      });
    }

    // Cinematic lower-angle highway composition showcasing depth, gantry, vehicles & horizon hills
    const computeCameraGoal = (mode: CameraMode, followT: number) => {
      roadCurve.getPointAt(centerT, _pos);
      roadCurve.getTangentAt(centerT, _tan).setY(0).normalize();
      _right.crossVectors(_tan, _up).normalize();

      if (mode === 'elevated') {
        _targetGoal.copy(_pos).addScaledVector(_tan, 12);
        _camGoal.copy(_pos).addScaledVector(_right, 68).addScaledVector(_tan, -56);
        _camGoal.y = 46;
      } else if (mode === 'topdown') {
        _targetGoal.copy(_pos);
        _camGoal.copy(_pos).addScaledVector(_right, 4);
        _camGoal.y = 220;
      } else if (mode === 'follow') {
        const ft = Math.max(0.05, Math.min(0.95, followT));
        roadCurve.getPointAt(ft, _targetGoal);
        roadCurve.getTangentAt(ft, _tan).setY(0).normalize();
        _camGoal.copy(_targetGoal).addScaledVector(_tan, -34);
        _camGoal.y = 11.5;
        _targetGoal.addScaledVector(_tan, 32);
      } else {
        // Hero cinematic 3/4 corridor view with strong leading lines
        _targetGoal.copy(_pos).addScaledVector(_tan, 38);
        _camGoal.copy(_pos).addScaledVector(_right, 28).addScaledVector(_tan, -74);
        _camGoal.y = 16.5;
      }
    };

    computeCameraGoal(cameraModeRef.current, centerT);
    camera.position.copy(_camGoal);
    controls.target.copy(_targetGoal);
    controls.update();

    resetCamTriggerRef.current = () => {
      cameraTransitionActiveRef.current = true;
      computeCameraGoal(cameraModeRef.current, centerT);
    };

    // Click-to-inspect raycasting against 100 m segment proxies
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };
    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickables, false);
      if (hits.length > 0) {
        const sid = hits[0].object.userData?.segmentId;
        if (sid) selectSegmentRef.current(String(sid), false);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let disposed = false;
    let frameId = 0;
    let followProgress = centerT;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    // Lightweight rain streak particle system (single LineSegments draw call — Intel Iris Xe friendly)
    const rainDropCount = qualityPreset === 'low' ? 320 : 620;
    const rainPositions = new Float32Array(rainDropCount * 6);
    const rainSeeds = new Float32Array(rainDropCount * 3);
    const rainRng = createSeededRng(9917);
    for (let i = 0; i < rainDropCount; i++) {
      const rx = (rainRng() - 0.5) * 180;
      const ry = rainRng() * 55;
      const rz = (rainRng() - 0.5) * 180;
      rainSeeds[i * 3] = rx;
      rainSeeds[i * 3 + 1] = ry;
      rainSeeds[i * 3 + 2] = rz;
      const idx = i * 6;
      rainPositions[idx] = rx;
      rainPositions[idx + 1] = ry;
      rainPositions[idx + 2] = rz;
      rainPositions[idx + 3] = rx - 0.18;
      rainPositions[idx + 4] = ry - 2.3;
      rainPositions[idx + 5] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xcad8e6,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const rainLines = new THREE.LineSegments(rainGeo, rainMat);
    rainLines.visible = false;
    rainLines.frustumCulled = false;
    scene.add(rainLines);
    geometries.push(rainGeo);
    materials.push(rainMat);

    const applyScenarioVisuals = () => {
      const { applied, conditions, result } = scenarioStateRef.current;
      const rain = applied ? conditions.rainfall : 'NONE';
      const vis = applied ? conditions.visibility : 'CLEAR';
      const srf = applied ? conditions.surface : 'GOOD';
      const trf = applied ? conditions.trafficSurge : 'NORMAL';

      // Fog & atmosphere tint
      const fog = scene.fog as THREE.FogExp2;
      if (vis === 'LOW_FOG') {
        fog.density = 0.0062;
        fog.color.setHex(0x9b9f96);
        (scene.background as THREE.Color).setHex(0x9b9f96);
        skyMat.color.setHex(0xa8aba2);
        sunLight.intensity = 1.05;
        hemi.intensity = 0.72;
      } else if (vis === 'HAZE' || rain === 'HEAVY') {
        fog.density = 0.0031;
        fog.color.setHex(0x8e938c);
        (scene.background as THREE.Color).setHex(0x8e938c);
        skyMat.color.setHex(0x9ea29a);
        sunLight.intensity = 1.35;
        hemi.intensity = 0.8;
      } else if (rain === 'MODERATE') {
        fog.density = 0.002;
        fog.color.setHex(0xa6a9a0);
        (scene.background as THREE.Color).setHex(0xa6a9a0);
        skyMat.color.setHex(0xbabdb4);
        sunLight.intensity = 1.85;
        hemi.intensity = 0.86;
      } else {
        fog.density = 0.00105;
        fog.color.setHex(horizonColor);
        (scene.background as THREE.Color).setHex(horizonColor);
        skyMat.color.setHex(0xffffff);
        sunLight.intensity = 2.55;
        hemi.intensity = 0.96;
      }

      // Wet / worn asphalt roughness & specular reflection
      if (rain === 'HEAVY' || srf === 'DAMAGED_WET') {
        roadMat.roughness = 0.42;
        roadMat.metalness = 0.16;
        roadMat.color.setHex(0xb6c0c8);
      } else if (rain === 'MODERATE' || srf === 'WORN') {
        roadMat.roughness = 0.62;
        roadMat.metalness = 0.1;
        roadMat.color.setHex(0xd4dce2);
      } else {
        roadMat.roughness = 0.94;
        roadMat.metalness = 0.04;
        roadMat.color.setHex(0xffffff);
      }

      // Rain streak intensity & visibility
      rainIntensityRef.current = rain === 'HEAVY' ? 2 : rain === 'MODERATE' ? 1 : 0;
      rainLines.visible = rainIntensityRef.current > 0;
      rainMat.opacity = rain === 'HEAVY' ? 0.52 : 0.28;

      // Traffic speed modifier reflects caution in rain/fog/congestion
      let spdMult = 1;
      if (rain === 'HEAVY') spdMult *= 0.68;
      else if (rain === 'MODERATE') spdMult *= 0.84;
      if (vis === 'LOW_FOG') spdMult *= 0.66;
      else if (vis === 'HAZE') spdMult *= 0.88;
      if (trf === 'CONGESTED') spdMult *= 0.58;
      else if (trf === 'ELEVATED') spdMult *= 0.8;
      scenarioSpeedMultRef.current = spdMult;

      // Update segment risk strip colors to reflect simulated escalation when active
      riskStripEntries.forEach((entry) => {
        if (applied && result && result.segmentId === entry.segmentId) {
          entry.mat.color.set(RISK_COLORS[result.simulatedLevel]);
          entry.mat.opacity = 0.95;
        } else {
          entry.mat.color.set(entry.baseColor);
          entry.mat.opacity = entry.isSelected ? 0.92 : 0.68;
        }
      });
    };

    const applyRiskFilter = () => {
      const rf = scenarioStateRef.current.riskFilter;
      riskStripEntries.forEach((entry) => {
        const matches = rf === 'ALL' || entry.baseLevel === rf;
        entry.meshes.forEach((m) => {
          m.visible = matches;
        });
      });
    };

    sceneLiveRef.current = { applyScenarioVisuals, applyRiskFilter };
    applyScenarioVisuals();
    applyRiskFilter();

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.1, clock.getDelta());

      if (rainIntensityRef.current > 0) {
        const attr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const fallSpeed = rainIntensityRef.current === 2 ? 48 : 30;
        const streakLen = rainIntensityRef.current === 2 ? 2.6 : 1.7;
        const cx = controls.target.x;
        const cz = controls.target.z;
        for (let i = 0; i < rainDropCount; i++) {
          const idx = i * 6;
          let y = arr[idx + 1] - fallSpeed * dt;
          if (y < 0) y += 55;
          const x = cx + rainSeeds[i * 3];
          const z = cz + rainSeeds[i * 3 + 2];
          arr[idx] = x;
          arr[idx + 1] = y;
          arr[idx + 2] = z;
          arr[idx + 3] = x - 0.22;
          arr[idx + 4] = y - streakLen;
          arr[idx + 5] = z;
        }
        attr.needsUpdate = true;
      }

      if (!pausedRef.current) {
        const spdMult = scenarioSpeedMultRef.current;
        const minHeadwayNorm = 20 / Math.max(totalLenM, 100);
        followProgress = (followProgress + dt * 0.025 * spdMult) % 0.92;
        for (let i = 0; i < trafficUnits.length; i++) {
          const u = trafficUnits[i];
          // Smooth same-lane following-distance modulation to prevent vehicle clipping
          let paceFactor = 1.0;
          for (let j = 0; j < trafficUnits.length; j++) {
            if (i === j) continue;
            const other = trafficUnits[j];
            if (other.direction !== u.direction || Math.abs(other.laneOffset - u.laneOffset) > 1.2) continue;
            const ahead = ((other.t - u.t) * u.direction + 1) % 1;
            if (ahead > 0.0001 && ahead < minHeadwayNorm) {
              const targetPace = Math.max(0.28, (ahead / minHeadwayNorm) * 0.95);
              if (targetPace < paceFactor) paceFactor = targetPace;
            }
          }
          const effSpeedMps = u.speedMps * spdMult * paceFactor;
          u.t = (u.t + dt * (u.speedNorm * spdMult * paceFactor) * u.direction + 1) % 1;
          roadCurve.getPointAt(u.t, _pos);
          roadCurve.getTangentAt(u.t, _tan).setY(0).normalize();
          _right.crossVectors(_tan, _up).normalize();
          // Crowned deck height matching cross-section
          const crownY = 0.22 - (Math.abs(u.laneOffset) / roadHalfWidth) * 0.05;
          u.mesh.position.set(
            _pos.x + _right.x * u.laneOffset,
            crownY,
            _pos.z + _right.z * u.laneOffset
          );
          _look.copy(u.mesh.position).addScaledVector(_tan, u.direction);
          u.mesh.lookAt(_look);

          // Physical wheel rotation
          const deltaAngle = (effSpeedMps * dt) / u.wheelRadius;
          for (let w = 0; w < u.wheels.length; w++) {
            u.wheels[w].rotation.x += deltaAngle;
          }
        }
      }

      if (cameraModeRef.current === 'follow') {
        computeCameraGoal('follow', 0.08 + followProgress);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoal.x, 3.0, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoal.y, 3.0, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoal.z, 3.0, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetGoal.x, 4.0, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetGoal.y, 4.0, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetGoal.z, 4.0, dt);
      } else if (cameraTransitionActiveRef.current) {
        computeCameraGoal(cameraModeRef.current, centerT);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoal.x, 4.0, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoal.y, 4.0, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoal.z, 4.0, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetGoal.x, 4.5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetGoal.y, 4.5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetGoal.z, 4.5, dt);
        if (camera.position.distanceTo(_camGoal) < 0.8) {
          cameraTransitionActiveRef.current = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      sceneLiveRef.current = null;
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTex.dispose();
      renderer.dispose();
    };
  }, [windowData, corridor, qualityPreset, retryKey]);

  const toggleFullscreen = async () => {
    const el = wrapperRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // ignore iframe restriction
    }
  };

  if (webglFailed) {
    return (
      <div className={`flex flex-col items-center justify-center bg-[#EBE9E1] p-8 text-center ${className}`}>
        <div className="max-w-md rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-6 space-y-3">
          <h3 className="text-base font-semibold text-[#261410]">3D highway viewport unavailable</h3>
          <p className="text-xs text-[#5B423B] leading-relaxed">
            WebGL was disabled or its graphics context was interrupted. You can retry initializing
            the digital twin or continue all analysis and inspection tasks in the 2D corridor map.
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setWebglFailed(false);
                setRetryKey((k) => k + 1);
              }}
              className="inline-flex items-center gap-1.5 rounded bg-[#E43D12] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#C7320B] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry 3D
            </button>
            {onReturnToMap && (
              <button
                type="button"
                onClick={onReturnToMap}
                className="inline-flex items-center gap-1.5 rounded border border-[#C8C0B0] bg-[#E1DDD2] px-3.5 py-2 text-xs font-medium text-[#261410] hover:border-[#E43D12] cursor-pointer"
              >
                <MapIcon className="w-3.5 h-3.5" />
                2D corridor map
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const centerSeg = windowData?.centerSeg;

  return (
    <div ref={wrapperRef} className={`relative w-full h-full overflow-hidden bg-[#a8b6be] ${className}`}>
      <div ref={mountRef} className="w-full h-full" />

      {centerSeg && !hudCollapsed && (
        <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-md border border-[#C8C0B0] bg-[#E1DDD2]/94 px-3 py-2">
          <div className="flex items-center gap-2 text-xs font-medium text-[#261410]">
            <span className="font-mono">{centerSeg.id}</span>
            <span className="text-[#C8C0B0]">·</span>
            <span>{centerSeg.locality}</span>
            <span className="text-[#C8C0B0]">·</span>
            <span className="font-mono text-[#261410]">{formatChainage(centerSeg)}</span>
            <span className="text-[#C8C0B0]">·</span>
            <span
              className="font-mono font-semibold tabular-nums"
              style={{
                color: RISK_COLORS[
                  scenarioApplied && activeScenarioResult?.segmentId === centerSeg.id
                    ? activeScenarioResult.simulatedLevel
                    : centerSeg.assessment.riskLevel
                ],
              }}
            >
              {scenarioApplied && activeScenarioResult?.segmentId === centerSeg.id
                ? `${activeScenarioResult.simulatedScore?.toFixed(1) ?? 'N/A'} / 100 (sim.)`
                : centerSeg.assessment.overallScore !== null
                  ? `${centerSeg.assessment.overallScore.toFixed(1)} / 100`
                  : 'Insufficient data'}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-[#5B423B]">
            {scenarioApplied && activeScenarioResult
              ? `Simulated: ${activeScenarioResult.presetLabel} · Core score unchanged · Press H to hide HUD`
              : 'Simulated left-hand traffic · Click any 100 m stretch · Press H to hide HUD'}
          </div>
        </div>
      )}

      <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
        {onReturnToMap && !hudCollapsed && (
          <button
            type="button"
            onClick={onReturnToMap}
            className="inline-flex items-center gap-1.5 rounded border border-[#C8C0B0] bg-[#FFFFFF]/94 px-3 py-1.5 text-xs font-medium text-[#261410] hover:border-[#E43D12] transition-colors cursor-pointer whitespace-nowrap"
          >
            <MapIcon className="w-3.5 h-3.5 text-[#C2310C]" />
            2D Map
          </button>
        )}
        <button
          type="button"
          onClick={toggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen 3D view'}
          aria-label="Toggle fullscreen"
          className="flex h-8 w-8 items-center justify-center rounded border border-[#C8C0B0] bg-[#FFFFFF]/94 text-[#261410] hover:border-[#E43D12] transition-colors cursor-pointer"
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Collapsible Bottom Control Dock (no backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center">
        <button
          type="button"
          onClick={() => setHudCollapsed((c) => !c)}
          className="pointer-events-auto mb-1 inline-flex items-center gap-1.5 rounded border border-[#C8C0B0] bg-[#E1DDD2]/94 px-3 py-1 text-[11px] font-medium text-[#5B423B] hover:text-[#261410] transition-colors cursor-pointer whitespace-nowrap"
        >
          {hudCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{hudCollapsed ? 'Show controls' : 'Hide controls'}</span>
        </button>

        {!hudCollapsed && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-md border border-[#C8C0B0] bg-[#E1DDD2]/95 px-3 py-2 shadow-xl max-w-[94vw]">
            <div className="flex items-center gap-0.5 rounded border border-[#C8C0B0] bg-[#FFFFFF] p-0.5">
              <Camera className="mx-1.5 w-3.5 h-3.5 text-[#5B423B]" />
              {(['cinematic', 'elevated', 'topdown', 'follow'] as CameraMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setCameraMode(mode)}
                  className={`rounded px-2 py-1 text-[11px] font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                    cameraMode === mode
                      ? 'bg-[#E43D12] text-[#FFFFFF]'
                      : 'text-[#5B423B] hover:text-[#261410]'
                  }`}
                >
                  {mode === 'topdown' ? 'Top' : mode}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => resetCamTriggerRef.current()}
              title="Reset camera"
              className="inline-flex items-center gap-1 rounded border border-[#C8C0B0] bg-[#FFFFFF] px-2.5 py-1.5 text-[11px] font-medium text-[#261410] hover:border-[#E43D12] cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>

            <button
              type="button"
              onClick={() => setTrafficPaused(!trafficPaused)}
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                trafficPaused
                  ? 'border-[#8F6504]/60 bg-[#EFB11D]/12 text-[#8F6504]'
                  : 'border-[#C8C0B0] bg-[#FFFFFF] text-[#261410] hover:border-[#E43D12]'
              }`}
            >
              {trafficPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
              {trafficPaused ? 'Resume' : 'Pause'}
            </button>

            <button
              type="button"
              onClick={() => setShow3DBuildings(!show3DBuildings)}
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                show3DBuildings
                  ? 'border-[#E43D12]/60 bg-[#FFA2B6]/16 text-[#261410]'
                  : 'border-[#C8C0B0] bg-[#FFFFFF] text-[#5B423B]'
              }`}
            >
              <Building2 className="w-3 h-3" />
              Buildings
            </button>

            <button
              type="button"
              onClick={() => setShow3DRiskMarkers(!show3DRiskMarkers)}
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                show3DRiskMarkers
                  ? 'border-[#D6536D]/60 bg-[#D6536D]/14 text-[#AD334D]'
                  : 'border-[#C8C0B0] bg-[#FFFFFF] text-[#5B423B]'
              }`}
            >
              <ShieldAlert className="w-3 h-3" />
              Risk overlay
            </button>

            <button
              type="button"
              onClick={() => setShow3DAnnotations(!show3DAnnotations)}
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                show3DAnnotations
                  ? 'border-[#E43D12]/60 bg-[#FFA2B6]/16 text-[#261410]'
                  : 'border-[#C8C0B0] bg-[#FFFFFF] text-[#5B423B]'
              }`}
            >
              <Tag className="w-3 h-3" />
              Callouts
            </button>

            <select
              aria-label="3D rendering quality"
              value={qualityPreset}
              onChange={(e) => setQualityPreset(e.target.value as QualityPreset)}
              className="rounded border border-[#C8C0B0] bg-[#FFFFFF] px-2 py-1.5 text-[11px] font-medium text-[#261410] cursor-pointer"
            >
              <option value="low">Low GPU</option>
              <option value="balanced">Balanced</option>
              <option value="high">High</option>
            </select>
          </div>
        )}
      </div>
    </div>
  );
};
