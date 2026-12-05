(() => {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Constants & tiny utilities
   * ------------------------------------------------------------------ */

  const STORAGE_KEY = 'shapecraft.workspace.v1';
  const MODE_KEY = 'shapecraft.mode.v1';
  const TEMPLATE_STORAGE_KEY = 'shapecraft.templates.v1';
  const SETTINGS_KEY = 'shapecraft.settings.v1';
  const HISTORY_LIMIT = 80;
  const APP_VERSION = '2.20.0';
  const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
  const SHAPE_TYPES = ['rect', 'ellipse', 'triangle', 'star', 'polygon', 'poly'];
  const ALL_TYPES = [...SHAPE_TYPES, 'group'];
  const PALETTE = ['#5558E6', '#FF7D5E', '#1FB39A', '#F2B441', '#E45C84', '#3F8EFC', '#8A6CF6'];
  const PALETTE_3D = ['#6467F2', '#FF7D5E', '#22B9A0', '#F2B441', '#E85D9A', '#4F9DF7', '#9578F4'];
  const PRIMITIVES_3D = {
    box: { label: '立方体', icon: 'i-cube', restHeight: 0.8, blockDims: [1.6, 1.6, 1.6], blockColor: '#6467F2' },
    sphere: { label: '球体', icon: 'i-sphere', restHeight: 1, blockDims: [2, 2, 2], blockColor: '#FF7D5E' },
    cylinder: { label: '圆柱', icon: 'i-cylinder', restHeight: 0.9, blockDims: [1.56, 1.8, 1.56], blockColor: '#22B9A0' },
    cone: { label: '圆锥', icon: 'i-cone', restHeight: 1, blockDims: [2, 2, 2], blockColor: '#F2B441' },
    torus: { label: '圆环', icon: 'i-torus', restHeight: 0.34, blockDims: [2.36, 0.64, 2.36], blockColor: '#E85D9A' }
  };
  const MC_BLOCK_FIT = 1;
  const MATERIAL_PRESETS_3D = {
    matte: { roughness: 0.72, metalness: 0.03, opacity: 1 },
    gloss: { roughness: 0.2, metalness: 0.08, opacity: 1 },
    metal: { roughness: 0.24, metalness: 0.78, opacity: 1 },
    glass: { roughness: 0.06, metalness: 0.04, opacity: 0.36 }
  };
  const SCENE3D_BACKGROUNDS = ['#E9EDF4', '#F3EBDD', '#E3ECE8', '#F0E8ED'];
  const SHAPE_META = {
    rect: { label: '矩形', icon: 'i-rect' },
    ellipse: { label: '椭圆', icon: 'i-ellipse' },
    triangle: { label: '三角形', icon: 'i-triangle' },
    star: { label: '星形', icon: 'i-star' },
    polygon: { label: '多边形', icon: 'i-polygon' },
    poly: { label: '路径', icon: 'i-polygon' },
    group: { label: '组合', icon: 'i-group' }
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const finite = (value, fallback = 0) => {
    if (value === null || value === undefined || value === '') return fallback;
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  };
  const round = (value, places = 2) => {
    const power = 10 ** places;
    return Math.round(value * power) / power;
  };
  const formatNumber = (value, places = 1) => {
    const fixed = round(finite(value), places);
    return Object.is(fixed, -0) ? '0' : String(fixed);
  };
  const escapeHTML = (value) => String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  const escapeAttr = escapeHTML;
  const uid = (() => {
    let counter = 0;
    return (prefix = 'n') => {
      counter += 1;
      return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    };
  })();
  const deepClone = (value) => JSON.parse(JSON.stringify(value));
  const isTypingTarget = (target) => {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  };

  /* ------------------------------------------------------------------ *
   * Colors
   * ------------------------------------------------------------------ */

  let colorContext = null;
  function getColorContext() {
    if (!colorContext) {
      colorContext = document.createElement('canvas').getContext('2d');
    }
    return colorContext;
  }

  function cssColorSupported(value) {
    if (window.CSS && typeof window.CSS.supports === 'function') {
      return window.CSS.supports('color', value);
    }
    return true;
  }

  function normalizeColor(value, fallback = null) {
    if (value === undefined || value === null) return fallback;
    const raw = String(value).trim();
    if (!raw) return fallback;
    const lower = raw.toLowerCase();
    if (lower === 'none' || lower === 'transparent') return lower;
    if (!cssColorSupported(raw)) return fallback;
    try {
      const ctx = getColorContext();
      ctx.fillStyle = '#000000';
      ctx.fillStyle = raw;
      return ctx.fillStyle;
    } catch (error) {
      return fallback;
    }
  }

  function toHex6(value, fallback = '#000000') {
    const color = normalizeColor(value, fallback) || fallback;
    if (color === 'none' || color === 'transparent') return fallback;
    if (/^#[0-9a-f]{6}$/i.test(color)) return color.toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(color)) {
      return `#${color.slice(1).split('').map((part) => part + part).join('')}`.toUpperCase();
    }
    const match = color.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
    if (match) {
      const toHex = (part) => clamp(Math.round(Number(part)), 0, 255).toString(16).padStart(2, '0');
      return `#${toHex(match[1])}${toHex(match[2])}${toHex(match[3])}`.toUpperCase();
    }
    return fallback;
  }

  function displayColor(value) {
    if (!value || value === 'none') return '无';
    return toHex6(value);
  }

  /* ------------------------------------------------------------------ *
   * Matrix math (SVG / Canvas affine matrices: [a, b, c, d, e, f])
   * ------------------------------------------------------------------ */

  const IDENTITY = [1, 0, 0, 1, 0, 0];

  function multiply(m, n) {
    return [
      m[0] * n[0] + m[2] * n[1],
      m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3],
      m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4],
      m[1] * n[4] + m[3] * n[5] + m[5]
    ];
  }

  function translation(x, y) {
    return [1, 0, 0, 1, x, y];
  }

  function rotation(degrees) {
    const radians = (degrees * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    return [cos, sin, -sin, cos, 0, 0];
  }

  function scaling(x, y = x) {
    return [x, 0, 0, y, 0, 0];
  }

  function applyMatrix(matrix, point) {
    return {
      x: matrix[0] * point.x + matrix[2] * point.y + matrix[4],
      y: matrix[1] * point.x + matrix[3] * point.y + matrix[5]
    };
  }

  function invertMatrix(matrix) {
    const [a, b, c, d, e, f] = matrix;
    const det = a * d - b * c;
    if (Math.abs(det) < 1e-10) return [...IDENTITY];
    const inv = 1 / det;
    return [
      d * inv,
      -b * inv,
      -c * inv,
      a * inv,
      (c * f - d * e) * inv,
      (b * e - a * f) * inv
    ];
  }

  function matrixAttribute(matrix) {
    return matrix.map((value) => round(value, 6)).join(' ');
  }

  function matrixIsValid(value) {
    return Array.isArray(value)
      && value.length === 6
      && value.every((entry) => Number.isFinite(Number(entry)));
  }

  function normalizeMatrix(value) {
    if (!matrixIsValid(value)) return [...IDENTITY];
    return value.map((entry) => Number(entry));
  }

  function sanitizeImportedMatrix(value) {
    const matrix = normalizeMatrix(value).map((entry) => clamp(entry, -1e6, 1e6));
    const determinant = matrix[0] * matrix[3] - matrix[1] * matrix[2];
    if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-8) return [...IDENTITY];
    return matrix;
  }

  /* ------------------------------------------------------------------ *
   * DOM references
   * ------------------------------------------------------------------ */

  const els = {
    appShell: $('#appShell'),
    topbar: $('.topbar'),
    docName: $('#docName'),
    saveState: $('#saveState'),
    saveText: $('#saveText'),
    undoBtn: $('#undoBtn'),
    redoBtn: $('#redoBtn'),
    newBtn: $('#newBtn'),
    shortcutsBtn: $('#shortcutsBtn'),
    importBtn: $('#importBtn'),
    exportBtn: $('#exportBtn'),
    exportMenu: $('#exportMenu'),
    fileInput: $('#fileInput'),
    toolButtons: $$('.tool-btn[data-tool]'),
    toolrail: $('.toolrail'),
    canvasShell: $('#canvasShell'),
    canvasSurface: $('#canvasSurface'),
    stageSvg: $('#stageSvg'),
    sceneDefs: $('#sceneDefs'),
    worldGroup: $('#worldGroup'),
    artboardRect: $('#artboardRect'),
    sceneGroup: $('#sceneGroup'),
    overlaySvg: $('#overlaySvg'),
    overlayGroup: $('#overlayGroup'),
    handlesLayer: $('#handlesLayer'),
    cropMarquee: $('#cropMarquee'),
    borderCropOverlay: $('#borderCropOverlay'),
    borderCropFrame: $('#borderCropFrame'),
    borderCropApplyBtn: $('#borderCropApplyBtn'),
    borderCropCancelBtn: $('#borderCropCancelBtn'),
    artboardBadge: $('#artboardBadge'),
    artboardBadgeSize: $('#artboardBadgeSize'),
    emptyState: $('#emptyState'),
    emptyExampleBtn: $('#emptyExampleBtn'),
    zoomValue: $('#zoomValue'),
    zoomFit: $('#zoomFit'),
    sizeBadge: $('#sizeBadge'),
    angleBadge: $('#angleBadge'),
    inspectorScroll: $('#inspectorScroll'),
    layersList: $('#layersList'),
    layerCount: $('#layerCount'),
    cleanEmptyBtn: $('#cleanEmptyBtn'),
    contextMenu: $('#contextMenu'),
    cropMenuBtn: $('#cropMenuBtn'),
    cropMenu: $('#cropMenu'),
    toastStack: $('#toastStack'),
    dropOverlay: $('#dropOverlay'),
    shortcutsModal: $('#shortcutsModal'),
    closeShortcuts: $('#closeShortcuts'),
    settingsBtn: $('#settingsBtn'),
    settingsRailBtn: $('#settingsRailBtn'),
    settingsModal: $('#settingsModal'),
    settingsCloseBtn: $('#settingsCloseBtn'),
    settingsDoneBtn: $('#settingsDoneBtn'),
    settingMcNormalizeToggle: $('#settingMcNormalizeToggle'),
    modalExampleBtn: $('#modalExampleBtn'),
    exampleBtn: $('#exampleBtn'),
    helpRailBtn: $('#helpRailBtn'),
    quickShapes: $$('.quick-shape[data-quick]'),
    zoomButtons: $$('[data-zoom]'),
    modeSwitch: $('#modeSwitch'),
    modeButtons: $$('#modeSwitch [data-mode]'),
    tools2d: $('#tools2d'),
    tools3d: $('#tools3d'),
    tools3dLabel: $('#tools3dLabel'),
    add3dButtons: $$('[data-add3d]'),
    customRail2d: $('#customRail2d'),
    customRail3d: $('#customRail3d'),
    customSep3d: $('#customSep3d'),
    customBtn2d: $('#customBtn2d'),
    customBtn3d: $('#customBtn3d'),
    customCount2d: $('#customCount2d'),
    customCount3d: $('#customCount3d'),
    customPinned2d: $('#customPinned2d'),
    customPinned3d: $('#customPinned3d'),
    customPopover: $('#customPopover'),
    customPopoverCount: $('#customPopoverCount'),
    customPopoverList: $('#customPopoverList'),
    customPopoverFoot: $('#customPopoverFoot'),
    customPopoverManage: $('#customPopoverManage'),
    templateModal: $('#templateModal'),
    templateCloseBtn: $('#templateCloseBtn'),
    templateNewBtn: $('#templateNewBtn'),
    templateSearch: $('#templateSearch'),
    templateFilters: $('#templateFilters'),
    templateGroupFilters: $('#templateGroupFilters'),
    templateGroupFilterSelect: $('#templateGroupFilterSelect'),
    templateBatchBtn: $('#templateBatchBtn'),
    templateBatchBar: $('#templateBatchBar'),
    templateBatchCount: $('#templateBatchCount'),
    templateBatchGroupSelect: $('#templateBatchGroupSelect'),
    templateBatchApplyBtn: $('#templateBatchApplyBtn'),
    templateBatchCancelBtn: $('#templateBatchCancelBtn'),
    templateManageGroupsBtn: $('#templateManageGroupsBtn'),
    templateGroupsModal: $('#templateGroupsModal'),
    templateGroupsTree: $('#templateGroupsTree'),
    templateGroupsCloseBtn: $('#templateGroupsCloseBtn'),
    templateGroupsDoneBtn: $('#templateGroupsDoneBtn'),
    templateGroupsNewRootBtn: $('#templateGroupsNewRootBtn'),
    templateGrid: $('#templateGrid'),
    templateEmpty: $('#templateEmpty'),
    templateEmptyTitle: $('#templateEmptyTitle'),
    templateEmptyCopy: $('#templateEmptyCopy'),
    templateEmptyNewBtn: $('#templateEmptyNewBtn'),
    templateDetail: $('#templateDetail'),
    templateDoneBtn: $('#templateDoneBtn'),
    threeViewport: $('#threeViewport'),
    threeMarquee: $('#threeMarquee'),
    threeBoxSelectBtn: $('#threeBoxSelectBtn'),
    threeBackdrop: $('#threeBackdrop'),
    threeCanvasHost: $('#threeCanvasHost'),
    threeEmpty: $('#threeEmpty'),
    threeExampleBtn: $('#threeExampleBtn'),
    threeStatus: $('#threeStatus'),
    threeHint: $('#threeHint'),
    mcModeBtn: $('#mcModeBtn'),
    mcPanel: $('#mcPanel'),
    mcTypeLabel: $('#mcTypeLabel'),
    mcClearBtn: $('#mcClearBtn'),
    mcColorDot: $('#mcColorDot'),
    mcPreviewSlot: $('#mcPreviewSlot'),
    mcPreviewCanvas: $('#mcPreviewCanvas'),
    mcCustomThumb: $('#mcCustomThumb'),
    mcAnchorDot: $('#mcAnchorDot'),
    mcCustomTools: $('#mcCustomTools'),
    mcCustomScale: $('#mcCustomScale'),
    mcCustomSettingsBtn: $('#mcCustomSettingsBtn'),
    mcPlacementSwitch: $('#mcPlacementSwitch'),
    mcModeOptions: $$('[data-mc-mode]'),
    mcOrientation: $('#mcOrientation'),
    mcRotateButtons: $$('[data-mc-rotate]'),
    mcRotateReset: $('#mcRotateReset'),
    mcBatchToggle: $('#mcBatchToggle'),
    mcBatchReplaceToggle: $('#mcBatchReplaceToggle'),
    threeTransformButtons: $$('[data-transform-mode]'),
    threeSnapBtn: $('#threeSnapBtn'),
    threeFreeOrbitBtn: $('#threeFreeOrbitBtn'),
    threeFrameBtn: $('#threeFrameBtn'),
    threeResetBtn: $('#threeResetBtn'),
    export2dGroup: $('#export2dGroup'),
    export3dGroup: $('#export3dGroup'),
    layersFoot: $('#layersFoot')
  };

  /* ------------------------------------------------------------------ *
   * Application state
   * ------------------------------------------------------------------ */

  let doc = null;
  let selection = [];
  let selection3d = [];
  let threeSelectionAnchorId = null;
  let mode = '2d';
  let activeTool = 'select';
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let past = [];
  let future = [];
  let drag = null;
  let borderCrop = null;
  let clipboard2D = null;
  let clipboard3D = null;
  let spaceDown = false;
  let aspectLocked = false;
  let colorCursor = 0;
  let colorCursor3D = 0;
  let pendingNudge = null;
  let nudgeTimer = null;
  let saveTimer = null;
  let layerDragId = null;
  let resizeObserver = null;
  let initialized = false;
  let lastSelectionSignature = '';
  let transformMode3D = 'translate';
  let snap3D = true;
  let shiftDown = false;
  let freeOrbit3D = false;
  let threeInitialized = false;
  let threeFailed = false;
  let threeRenderer = null;
  let threeScene = null;
  let threeCamera = null;
  let threeOrbit = null;
  let boxSelect3D = false;
  let threeBoxMarquee = null;
  let threeTransform = null;
  let threeRoot = null;
  let threeGridGroup = null;
  let threeShadowPlane = null;
  let threeDirLight = null;
  let threeHelperGroup = null;
  let threeObjectMap = new Map();
  let threeSelectionHelpers = [];
  let threeLoopActive = false;
  let threeRafId = null;
  let threePointerDown = null;
  let threeClickBlockUntil = 0;
  let threeGestureBefore = null;
  let threeGestureBefore2D = [];
  let threeGestureBefore3D = [];
  let threeFirstEntry = true;
  let threeResizeObserver = null;
  let threeMcHighlight = null;
  let mcThumbRenderer = null;
  let mcThumbScene = null;
  let mcThumbCamera = null;
  let mcThumbMesh = null;
  let mcThumbType = null;
  let mcThumbTemplateKey = null;
  let mcThumbFailed = false;
  let mcPointer = { x: 0, y: 0, inside: false };
  let mcHoverDirty = false;
  let mcMode = false;
  let mcBlockType = null;
  let mcTemplateId = null;
  let mcPlacementMode = 'snap';
  let mcManualRotation = { x: 0, y: 0, z: 0 };
  let mcBatchMode = false;
  let mcBatchReplace = false;
  let mcBatchStart = null;
  let threeBatchGhost = null;
  let templates = [];
  let templateGroups = [];
  let activeTemplateId = null;
  let templateFilter = 'all';
  let templateGroupFilter = 'all';
  let templateQuery = '';
  let templateBatchMode = false;
  let templateBatchSelection = new Set();
  let templateThumbRenderer = null;
  const templateThumbCache = new Map();
  let customPopoverMode = null;
  let customPopoverTimer = null;
  let templateMetaTimer = null;
  let templateStorageWarned = false;
  let appSettings = { mcAutoNormalize: false };

  /* ------------------------------------------------------------------ *
   * Document & node modelling
   * ------------------------------------------------------------------ */

  function createScene3D(options = {}) {
    return {
      nodes: Array.isArray(options.nodes) ? options.nodes : [],
      background: normalizeColor(options.background, '#E9EDF4') || '#E9EDF4',
      grid: options.grid !== false,
      shadows: options.shadows !== false
    };
  }

  function createDocument(options = {}) {
    return {
      format: 'shapecraft',
      version: 2,
      name: options.name || '未命名作品',
      canvas: {
        width: finite(options.width, 1200),
        height: finite(options.height, 800),
        background: normalizeColor(options.background, '#FFFFFF') || '#FFFFFF'
      },
      nodes: Array.isArray(options.nodes) ? options.nodes : [],
      scene3d: options.scene3d && typeof options.scene3d === 'object'
        ? createScene3D(options.scene3d)
        : createScene3D()
    };
  }

  function collectNodes(nodes = doc ? doc.nodes : [], bucket = []) {
    for (const node of nodes) {
      bucket.push(node);
      if (node.type === 'group' && Array.isArray(node.children)) {
        collectNodes(node.children, bucket);
      }
    }
    return bucket;
  }

  function findTopNode(id, nodes = doc ? doc.nodes : []) {
    return nodes.find((node) => node.id === id) || null;
  }

  function selectedNodes() {
    if (!doc) return [];
    return selection.map((id) => findTopNode(id)).filter(Boolean);
  }

  function sanitizeSelection(candidate = selection) {
    if (!doc) return [];
    const existing = new Set(doc.nodes.map((node) => node.id));
    const unique = [];
    for (const id of candidate) {
      if (existing.has(id) && !unique.includes(id)) unique.push(id);
    }
    return unique;
  }

  function nextNodeName(type, nodes = doc ? doc.nodes : []) {
    const base = SHAPE_META[type] ? SHAPE_META[type].label : '图形';
    const names = new Set(collectNodes(nodes).map((node) => node.name));
    let index = 1;
    while (names.has(`${base} ${index}`)) index += 1;
    return `${base} ${index}`;
  }

  function nextPaletteColor() {
    const color = PALETTE[colorCursor % PALETTE.length];
    colorCursor += 1;
    return color;
  }

  function sanitizeClipPolygons(raw) {
    if (!Array.isArray(raw)) return [];
    const clips = [];
    for (const entry of raw.slice(0, 8)) {
      const points = Array.isArray(entry)
        ? entry
        : (entry && Array.isArray(entry.points) ? entry.points : null);
      if (!points || points.length < 3) continue;
      const clean = points.slice(0, 64).map((point) => ({
        x: clamp(finite(point && point.x, 0), -20000, 20000),
        y: clamp(finite(point && point.y, 0), -20000, 20000)
      }));
      if (clean.length >= 3) clips.push(clean);
    }
    return clips;
  }

  function sanitizeShapeClip(raw) {
    if (!raw || typeof raw !== 'object' || !raw.node || typeof raw.node !== 'object') return null;
    let node = null;
    try {
      const copy = deepClone(raw.node);
      delete copy.shapeClip;
      delete copy.shapeClips;
      node = sanitizeNode(copy, { ids: new Set(), warnings: [], materialized: [] }, 0);
    } catch (error) {
      node = null;
    }
    if (!node) return null;
    return {
      node,
      matrix: normalizeMatrix(raw.matrix),
      inverted: raw.inverted === true
    };
  }

  function sanitizeShapeClips(raw) {
    if (!raw || typeof raw !== 'object') return [];
    const entries = [];
    if (raw.shapeClip) entries.push(raw.shapeClip);
    if (Array.isArray(raw.shapeClips)) entries.push(...raw.shapeClips);
    const clips = [];
    for (const entry of entries.slice(0, 24)) {
      const clean = sanitizeShapeClip(entry);
      if (clean) clips.push(clean);
    }
    return clips;
  }

  function nodeShapeClips(node) {
    if (!node) return [];
    if (Array.isArray(node.shapeClips)) {
      return node.shapeClip ? [...node.shapeClips, node.shapeClip] : node.shapeClips;
    }
    return node.shapeClip ? [node.shapeClip] : [];
  }

  function createShapeNode(type, options = {}) {
    const width = clamp(finite(options.width, 160), 1, 20000);
    const height = clamp(finite(options.height, 140), 1, 20000);
    const x = finite(options.x, 0);
    const y = finite(options.y, 0);
    let fill = normalizeColor(options.fill, null);
    if (!fill) fill = nextPaletteColor();
    return {
      id: options.id || uid(),
      type,
      name: options.name || nextNodeName(type, options.namesFrom || (doc ? doc.nodes : [])),
      matrix: normalizeMatrix(options.matrix || translation(x, y)),
      w: width,
      h: height,
      clips: sanitizeClipPolygons(options.clips),
      shapeClips: sanitizeShapeClips(options),
      fill,
      stroke: normalizeColor(options.stroke, '#1C1E27') || '#1C1E27',
      strokeWidth: clamp(finite(options.strokeWidth, 0), 0, 200),
      opacity: clamp(finite(options.opacity, 1), 0, 1),
      visible: options.visible !== false,
      locked: options.locked === true,
      radius: clamp(finite(options.radius, type === 'rect' ? 18 : 0), 0, 5000),
      points: clamp(Math.round(finite(options.points, 5)), 3, 24),
      innerRatio: clamp(finite(options.innerRatio, 0.46), 0.08, 0.95),
      sides: clamp(Math.round(finite(options.sides, 6)), 3, 24),
      closed: options.closed !== false,
      pts: Array.isArray(options.pts) ? options.pts.map((point) => ({ x: finite(point.x), y: finite(point.y) })) : null
    };
  }

  function createGroupNode(children, name, matrix = IDENTITY) {
    return {
      id: uid('g'),
      type: 'group',
      name: name || nextNodeName('group'),
      matrix: normalizeMatrix(matrix),
      opacity: 1,
      visible: true,
      locked: false,
      clips: [],
      shapeClips: [],
      children
    };
  }

  function intersectBounds(a, b) {
    const minX = Math.max(a.minX, b.minX);
    const minY = Math.max(a.minY, b.minY);
    const maxX = Math.min(a.maxX, b.maxX);
    const maxY = Math.min(a.maxY, b.maxY);
    if (maxX < minX || maxY < minY) {
      return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
    }
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  }

  function applyLocalClips(node, bounds) {
    let result = bounds;
    for (const shapeClip of nodeShapeClips(node)) {
      if (!shapeClip || !shapeClip.node || shapeClip.inverted) continue;
      const maskBounds = localBounds(shapeClip.node);
      const corners = [
        { x: maskBounds.minX, y: maskBounds.minY },
        { x: maskBounds.maxX, y: maskBounds.minY },
        { x: maskBounds.maxX, y: maskBounds.maxY },
        { x: maskBounds.minX, y: maskBounds.maxY }
      ].map((point) => applyMatrix(shapeClip.matrix, point));
      result = intersectBounds(result, boundsFromPoints(corners));
    }
    const clips = Array.isArray(node.clips) ? node.clips : [];
    for (const clip of clips) {
      if (!Array.isArray(clip) || clip.length < 3) continue;
      result = intersectBounds(result, boundsFromPoints(clip));
    }
    return result;
  }

  function localBounds(node) {
    if (!node) return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
    if (node.type === 'group') {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const child of node.children || []) {
        const bounds = localBounds(child);
        const corners = [
          { x: bounds.minX, y: bounds.minY },
          { x: bounds.maxX, y: bounds.minY },
          { x: bounds.maxX, y: bounds.maxY },
          { x: bounds.minX, y: bounds.maxY }
        ].map((point) => applyMatrix(child.matrix, point));
        for (const corner of corners) {
          minX = Math.min(minX, corner.x);
          minY = Math.min(minY, corner.y);
          maxX = Math.max(maxX, corner.x);
          maxY = Math.max(maxY, corner.y);
        }
      }
      if (!Number.isFinite(minX)) {
        return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
      }
      return applyLocalClips(node, { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY });
    }
    return applyLocalClips(node, {
      minX: -node.w / 2,
      minY: -node.h / 2,
      maxX: node.w / 2,
      maxY: node.h / 2,
      width: node.w,
      height: node.h
    });
  }

  function nodeWorldCorners(node) {
    const bounds = localBounds(node);
    return [
      { x: bounds.minX, y: bounds.minY },
      { x: bounds.maxX, y: bounds.minY },
      { x: bounds.maxX, y: bounds.maxY },
      { x: bounds.minX, y: bounds.maxY }
    ].map((point) => applyMatrix(node.matrix, point));
  }

  function nodeWorldBounds(node) {
    const corners = nodeWorldCorners(node);
    return boundsFromPoints(corners);
  }

  function boundsFromPoints(points) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
    if (!Number.isFinite(minX)) {
      return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
    }
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  }

  function selectionWorldBounds(nodes = selectedNodes()) {
    const all = [];
    for (const node of nodes) all.push(...nodeWorldCorners(node));
    return boundsFromPoints(all);
  }

  function nodeDisplayInfo(node) {
    const bounds = localBounds(node);
    const m = node.matrix;
    const scaleX = Math.hypot(m[0], m[1]);
    const scaleY = Math.hypot(m[2], m[3]);
    const center = applyMatrix(m, {
      x: (bounds.minX + bounds.maxX) / 2,
      y: (bounds.minY + bounds.maxY) / 2
    });
    return {
      centerX: center.x,
      centerY: center.y,
      width: Math.max(0, bounds.width * scaleX),
      height: Math.max(0, bounds.height * scaleY),
      rotation: (Math.atan2(m[1], m[0]) * 180) / Math.PI,
      bounds
    };
  }

  function setNodeWorldCenter(node, x, y) {
    const info = nodeDisplayInfo(node);
    node.matrix[4] += x - info.centerX;
    node.matrix[5] += y - info.centerY;
  }

  function setNodeDisplayWidth(node, width) {
    const info = nodeDisplayInfo(node);
    if (info.width < 1e-6) return;
    const factor = Math.max(0.001, width) / info.width;
    node.matrix[0] *= factor;
    node.matrix[1] *= factor;
  }

  function setNodeDisplayHeight(node, height) {
    const info = nodeDisplayInfo(node);
    if (info.height < 1e-6) return;
    const factor = Math.max(0.001, height) / info.height;
    node.matrix[2] *= factor;
    node.matrix[3] *= factor;
  }

  function scaleNodeUniform(node, factor) {
    setNodeDisplayWidth(node, nodeDisplayInfo(node).width * factor);
    setNodeDisplayHeight(node, nodeDisplayInfo(node).height * factor);
  }

  function setNodeRotation(node, targetDegrees) {
    const info = nodeDisplayInfo(node);
    let delta = targetDegrees - info.rotation;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    if (Math.abs(delta) < 1e-7) return;
    const pivot = { x: info.centerX, y: info.centerY };
    const transform = multiply(
      multiply(translation(pivot.x, pivot.y), rotation(delta)),
      translation(-pivot.x, -pivot.y)
    );
    node.matrix = multiply(transform, node.matrix);
  }

  function countShapes(nodes = doc ? doc.nodes : []) {
    return collectNodes(nodes).filter((node) => node.type !== 'group').length;
  }

  function countGroups(nodes = doc ? doc.nodes : []) {
    return collectNodes(nodes).filter((node) => node.type === 'group').length;
  }

  function getAllNames(nodes = doc ? doc.nodes : []) {
    return new Set(collectNodes(nodes).map((node) => node.name));
  }

  /* ------------------------------------------------------------------ *
   * 3D scene modelling
   * ------------------------------------------------------------------ */

  function collect3DNodes(nodes = doc && doc.scene3d ? doc.scene3d.nodes : [], bucket = []) {
    for (const node of nodes) {
      bucket.push(node);
      if (node.type === 'group' && Array.isArray(node.children)) {
        collect3DNodes(node.children, bucket);
      }
    }
    return bucket;
  }

  function find3DNode(id, nodes = doc && doc.scene3d ? doc.scene3d.nodes : []) {
    for (const node of nodes) {
      if (node.id === id) return node;
      if (node.type === 'group' && Array.isArray(node.children)) {
        const found = find3DNode(id, node.children);
        if (found) return found;
      }
    }
    return null;
  }

  function findTop3DNode(id, nodes = doc && doc.scene3d ? doc.scene3d.nodes : []) {
    return nodes.find((node) => node.id === id) || null;
  }

  function selected3DNodes() {
    if (!doc || !doc.scene3d) return [];
    return selection3d.map((id) => findTop3DNode(id)).filter(Boolean);
  }

  function sanitize3DSelection(candidate = selection3d) {
    if (!doc || !doc.scene3d) return [];
    const existing = new Set(doc.scene3d.nodes.map((node) => node.id));
    const unique = [];
    for (const id of candidate) {
      if (existing.has(id) && !unique.includes(id)) unique.push(id);
    }
    return unique;
  }

  function next3DName(type, nodes = doc && doc.scene3d ? doc.scene3d.nodes : []) {
    const base = type === 'group' ? '三维组合' : (PRIMITIVES_3D[type] ? PRIMITIVES_3D[type].label : '体块');
    const names = new Set(collect3DNodes(nodes).map((node) => node.name));
    let index = 1;
    while (names.has(`${base} ${index}`)) index += 1;
    return `${base} ${index}`;
  }

  function nextPaletteColor3D() {
    const color = PALETTE_3D[colorCursor3D % PALETTE_3D.length];
    colorCursor3D += 1;
    return color;
  }

  function createShape3D(type, options = {}) {
    if (!PRIMITIVES_3D[type]) return null;
    const position = options.position || { x: 0, y: PRIMITIVES_3D[type].restHeight, z: 0 };
    const rotation = options.rotation || { x: 0, y: 0, z: 0 };
    const scale = options.scale || { x: 1, y: 1, z: 1 };
    let color = normalizeColor(options.color, null);
    if (!color || color === 'none') color = nextPaletteColor3D();
    return {
      id: options.id || uid('t'),
      type,
      name: options.name || next3DName(type, options.namesFrom || (doc && doc.scene3d ? doc.scene3d.nodes : [])),
      position: {
        x: finite(position.x, 0),
        y: finite(position.y, PRIMITIVES_3D[type].restHeight),
        z: finite(position.z, 0)
      },
      rotation: {
        x: finite(rotation.x, 0),
        y: finite(rotation.y, 0),
        z: finite(rotation.z, 0)
      },
      scale: {
        x: clamp(finite(scale.x, 1), 0.05, 20),
        y: clamp(finite(scale.y, 1), 0.05, 20),
        z: clamp(finite(scale.z, 1), 0.05, 20)
      },
      color,
      opacity: clamp(finite(options.opacity, 1), 0, 1),
      metalness: clamp(finite(options.metalness, 0.08), 0, 1),
      roughness: clamp(finite(options.roughness, 0.38), 0, 1),
      visible: options.visible !== false,
      locked: options.locked === true
    };
  }

  function createGroup3D(children, name, position = { x: 0, y: 0, z: 0 }) {
    return {
      id: uid('g3'),
      type: 'group',
      name: name || next3DName('group'),
      position: { x: finite(position.x, 0), y: finite(position.y, 0), z: finite(position.z, 0) },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      visible: true,
      locked: false,
      children
    };
  }

  function count3DShapes(nodes = doc && doc.scene3d ? doc.scene3d.nodes : []) {
    return collect3DNodes(nodes).filter((node) => node.type !== 'group').length;
  }

  function count3DGroups(nodes = doc && doc.scene3d ? doc.scene3d.nodes : []) {
    return collect3DNodes(nodes).filter((node) => node.type === 'group').length;
  }

  function reassign3DIds(node) {
    node.id = uid(node.type === 'group' ? 'g3' : 't');
    if (node.type === 'group' && Array.isArray(node.children)) {
      for (const child of node.children) reassign3DIds(child);
    }
  }

  /* ------------------------------------------------------------------ *
   * Shape geometry
   * ------------------------------------------------------------------ */

  function fitRadialPoints(rawPoints, width, height) {
    const bounds = boundsFromPoints(rawPoints);
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;
    const halfW = Math.max(0.0001, bounds.width / 2);
    const halfH = Math.max(0.0001, bounds.height / 2);
    return rawPoints.map((point) => ({
      x: ((point.x - centerX) / halfW) * (width / 2),
      y: ((point.y - centerY) / halfH) * (height / 2)
    }));
  }

  function starPointList(node) {
    const raw = [];
    const count = clamp(Math.round(node.points), 3, 24);
    for (let index = 0; index < count * 2; index += 1) {
      const angle = -Math.PI / 2 + (index * Math.PI) / count;
      const radius = index % 2 === 0 ? 1 : node.innerRatio;
      raw.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
    }
    return fitRadialPoints(raw, node.w, node.h);
  }

  function polygonPointList(node) {
    const raw = [];
    const count = clamp(Math.round(node.sides), 3, 24);
    for (let index = 0; index < count; index += 1) {
      const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
      raw.push({ x: Math.cos(angle), y: Math.sin(angle) });
    }
    return fitRadialPoints(raw, node.w, node.h);
  }

  function pointsAttribute(points) {
    return points.map((point) => `${round(point.x, 3)},${round(point.y, 3)}`).join(' ');
  }

  function shapePaintAttributes(node) {
    const fill = node.fill === 'none' ? 'none' : normalizeColor(node.fill, '#5558E6');
    const hasStroke = node.strokeWidth > 0 && node.stroke !== 'none';
    const stroke = hasStroke ? normalizeColor(node.stroke, '#1C1E27') : 'none';
    return `fill="${escapeAttr(fill)}" stroke="${escapeAttr(stroke)}" stroke-width="${round(node.strokeWidth, 3)}" stroke-linejoin="round" stroke-linecap="round"`;
  }

  function shapeMarkup(node) {
    const paint = shapePaintAttributes(node);
    switch (node.type) {
      case 'rect': {
        const radius = Math.max(0, Math.min(node.radius || 0, node.w / 2, node.h / 2));
        return `<rect x="${round(-node.w / 2, 3)}" y="${round(-node.h / 2, 3)}" width="${round(node.w, 3)}" height="${round(node.h, 3)}" rx="${round(radius, 3)}" ry="${round(radius, 3)}" ${paint}/>`;
      }
      case 'ellipse':
        return `<ellipse cx="0" cy="0" rx="${round(node.w / 2, 3)}" ry="${round(node.h / 2, 3)}" ${paint}/>`;
      case 'triangle': {
        const points = [
          { x: 0, y: -node.h / 2 },
          { x: node.w / 2, y: node.h / 2 },
          { x: -node.w / 2, y: node.h / 2 }
        ];
        return `<polygon points="${pointsAttribute(points)}" ${paint}/>`;
      }
      case 'star':
        return `<polygon points="${pointsAttribute(starPointList(node))}" ${paint}/>`;
      case 'polygon':
        return `<polygon points="${pointsAttribute(polygonPointList(node))}" ${paint}/>`;
      case 'poly': {
        const points = Array.isArray(node.pts) && node.pts.length
          ? node.pts
          : [{ x: -node.w / 2, y: -node.h / 2 }, { x: node.w / 2, y: node.h / 2 }];
        if (node.closed === false) {
          return `<polyline points="${pointsAttribute(points)}" fill="none" stroke="${escapeAttr(node.stroke === 'none' ? 'none' : normalizeColor(node.stroke, '#1C1E27'))}" stroke-width="${round(Math.max(1, node.strokeWidth), 3)}" stroke-linejoin="round" stroke-linecap="round"/>`;
        }
        return `<polygon points="${pointsAttribute(points)}" ${paint}/>`;
      }
      default:
        return '';
    }
  }

  function nodeClipId(node, index) {
    return `clip-${node.id}-${index}`;
  }

  function nodeShapeClipId(node, index) {
    return `shape-clip-${node.id}-${index}`;
  }

  function nodeShapeMaskId(node, index) {
    return `shape-mask-${node.id}-${index}`;
  }

  function shapeClipGeometryMarkup(node, matrix, maskPaint = false) {
    if (!node || node.visible === false) return '';
    if (node.type === 'group') {
      return (node.children || []).map((child) => shapeClipGeometryMarkup(
        child,
        multiply(matrix, child.matrix),
        maskPaint
      )).join('');
    }
    let markup = shapeMarkup(node);
    if (!markup) return '';
    if (maskPaint) {
      markup = markup
        .replace(/fill="[^"]*"/, 'fill="#000"')
        .replace(/stroke="[^"]*"/, 'stroke="none"');
    }
    return markup.replace(/\/>$/, ` transform="matrix(${matrixAttribute(matrix)})"/>`);
  }

  function shapeClipDefMarkup(node, index, shapeClip) {
    if (!shapeClip || !shapeClip.node) return '';
    if (shapeClip.inverted) {
      const geometry = shapeClipGeometryMarkup(shapeClip.node, shapeClip.matrix, true);
      if (!geometry) return '';
      return `<mask id="${escapeAttr(nodeShapeMaskId(node, index))}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000"><rect x="-100000" y="-100000" width="200000" height="200000" fill="#fff"/>${geometry}</mask>`;
    }
    const geometry = shapeClipGeometryMarkup(shapeClip.node, shapeClip.matrix);
    if (!geometry) return '';
    return `<clipPath id="${escapeAttr(nodeShapeClipId(node, index))}" clipPathUnits="userSpaceOnUse">${geometry}</clipPath>`;
  }

  function renderClipDefs(nodes) {
    const defs = [];
    const walk = (node) => {
      if (!node || node.visible === false) return;
      nodeShapeClips(node).forEach((shapeClip, index) => {
        const shapeClipDef = shapeClipDefMarkup(node, index, shapeClip);
        if (shapeClipDef) defs.push(shapeClipDef);
      });
      const clips = Array.isArray(node.clips) ? node.clips : [];
      for (let index = 0; index < clips.length; index += 1) {
        const points = clips[index];
        if (!Array.isArray(points) || points.length < 3) continue;
        defs.push(`<clipPath id="${escapeAttr(nodeClipId(node, index))}" clipPathUnits="userSpaceOnUse"><polygon points="${pointsAttribute(points)}"/></clipPath>`);
      }
      if (node.type === 'group') {
        for (const child of node.children || []) walk(child);
      }
    };
    for (const node of nodes) walk(node);
    return defs.join('');
  }

  function renderNodeMarkup(node, isTopLevel = false, forExport = false) {
    if (!node || node.visible === false) return '';
    const transform = `matrix(${matrixAttribute(node.matrix)})`;
    const opacity = node.opacity < 0.999 ? ` opacity="${round(node.opacity, 3)}"` : '';
    const data = isTopLevel && !forExport ? ` data-node-id="${escapeAttr(node.id)}"` : '';
    const pointer = isTopLevel && node.locked && !forExport ? ' style="pointer-events:none"' : '';
    const clips = Array.isArray(node.clips) ? node.clips : [];
    let content = node.type === 'group'
      ? (node.children || []).map((child) => renderNodeMarkup(child, false, forExport)).join('')
      : shapeMarkup(node);
    const shapeClips = nodeShapeClips(node);
    for (let index = shapeClips.length - 1; index >= 0; index -= 1) {
      const shapeClip = shapeClips[index];
      if (!shapeClip || !shapeClip.node) continue;
      content = shapeClip.inverted
        ? `<g mask="url(#${escapeAttr(nodeShapeMaskId(node, index))})">${content}</g>`
        : `<g clip-path="url(#${escapeAttr(nodeShapeClipId(node, index))})">${content}</g>`;
    }
    for (let index = clips.length - 1; index >= 0; index -= 1) {
      const points = clips[index];
      if (!Array.isArray(points) || points.length < 3) continue;
      content = `<g clip-path="url(#${escapeAttr(nodeClipId(node, index))})">${content}</g>`;
    }
    const className = node.type === 'group' ? 'scene-group' : 'scene-shape';
    return `<g${data} class="${className}" transform="${transform}"${opacity}${pointer}>${content}</g>`;
  }

  /* ------------------------------------------------------------------ *
   * Toast & save status
   * ------------------------------------------------------------------ */

  function toast(message, type = 'default', duration = 2600) {
    const node = document.createElement('div');
    node.className = `toast${type === 'success' ? ' is-success' : type === 'error' ? ' is-error' : ''}`;
    const dot = document.createElement('span');
    dot.className = 'toast-dot';
    const text = document.createElement('span');
    text.textContent = message;
    node.append(dot, text);
    els.toastStack.append(node);
    while (els.toastStack.children.length > 3) {
      els.toastStack.firstElementChild.remove();
    }
    window.setTimeout(() => {
      node.classList.add('is-leaving');
      window.setTimeout(() => node.remove(), 200);
    }, duration);
  }

  function setSaveState(text, mode = '') {
    if (!els.saveText) return;
    els.saveText.textContent = text;
    els.saveState.classList.remove('is-saving', 'is-saved');
    if (mode) els.saveState.classList.add(mode);
  }

  function scheduleSave() {
    if (!doc) return;
    setSaveState('保存中…', 'is-saving');
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, 320);
  }

  function saveNow() {
    if (!doc) return;
    try {
      const payload = { ...doc, savedAt: new Date().toISOString() };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(new Date());
      setSaveState(`已保存 · ${time}`, 'is-saved');
    } catch (error) {
      setSaveState('仅保存在当前页面');
    }
  }

  /* ------------------------------------------------------------------ *
   * History
   * ------------------------------------------------------------------ */

  function captureDocument() {
    return JSON.stringify(doc);
  }

  function pushPast(snapshot, previousSelection, previousSelection3D = selection3d) {
    past.push({
      snapshot,
      selection: [...previousSelection],
      selection3d: [...previousSelection3D]
    });
    if (past.length > HISTORY_LIMIT) past.shift();
    future = [];
    updateHistoryUI();
  }

  function updateHistoryUI() {
    if (els.undoBtn) els.undoBtn.disabled = past.length === 0;
    if (els.redoBtn) els.redoBtn.disabled = future.length === 0;
  }

  function commitGesture(beforeSnapshot, previousSelection, previousSelection3D = selection3d) {
    if (beforeSnapshot === captureDocument()) return false;
    pushPast(beforeSnapshot, previousSelection, previousSelection3D);
    scheduleSave();
    return true;
  }

  function runChange(mutator, options = {}) {
    if (!doc) return false;
    flushPendingNudge();
    closeContextMenu();
    const before = captureDocument();
    const previousSelection = [...selection];
    const previousSelection3D = [...selection3d];
    const result = mutator();
    if (before === captureDocument()) {
      if (options.render !== false) renderAll();
      return false;
    }
    pushPast(before, previousSelection, previousSelection3D);
    selection = sanitizeSelection(selection);
    selection3d = sanitize3DSelection(selection3d);
    if (options.render !== false) renderAll();
    scheduleSave();
    return result === undefined ? true : result;
  }

  function undo() {
    flushPendingNudge();
    if (drag || (threeTransform && threeTransform.dragging)) return;
    if (!past.length) return;
    closeMenus();
    const entry = past.pop();
    future.push({
      snapshot: captureDocument(),
      selection: [...selection],
      selection3d: [...selection3d]
    });
    doc = JSON.parse(entry.snapshot);
    selection = sanitizeSelection(entry.selection || []);
    selection3d = sanitize3DSelection(entry.selection3d || []);
    renderAll();
    scheduleSave();
    updateHistoryUI();
  }

  function redo() {
    flushPendingNudge();
    if (drag || (threeTransform && threeTransform.dragging)) return;
    if (!future.length) return;
    closeMenus();
    const entry = future.pop();
    past.push({
      snapshot: captureDocument(),
      selection: [...selection],
      selection3d: [...selection3d]
    });
    doc = JSON.parse(entry.snapshot);
    selection = sanitizeSelection(entry.selection || []);
    selection3d = sanitize3DSelection(entry.selection3d || []);
    renderAll();
    scheduleSave();
    updateHistoryUI();
  }

  function flushPendingNudge() {
    if (nudgeTimer) {
      window.clearTimeout(nudgeTimer);
      nudgeTimer = null;
    }
    if (!pendingNudge) return;
    const entry = pendingNudge;
    pendingNudge = null;
    if (entry.before !== captureDocument()) {
      pushPast(entry.before, entry.selection, entry.selection3d || []);
      scheduleSave();
    }
  }

  /* ------------------------------------------------------------------ *
   * Viewport & overlays
   * ------------------------------------------------------------------ */

  function worldToScreen(point) {
    return { x: point.x * zoom + panX, y: point.y * zoom + panY };
  }

  function screenToWorld(point) {
    return { x: (point.x - panX) / zoom, y: (point.y - panY) / zoom };
  }

  function clientToWorld(event) {
    const rect = els.canvasSurface.getBoundingClientRect();
    return screenToWorld({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  }

  function clientToCanvas(event) {
    const rect = els.canvasSurface.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function viewportCenterWorld() {
    const width = els.canvasSurface.clientWidth;
    const height = els.canvasSurface.clientHeight;
    return screenToWorld({ x: width / 2, y: height / 2 });
  }

  function fitView(options = {}) {
    if (!doc || !els.canvasShell) return;
    const bounds = els.canvasShell.getBoundingClientRect();
    if (bounds.width < 10 || bounds.height < 10) return;
    const paddingX = Math.min(140, Math.max(64, bounds.width * 0.09));
    const paddingY = Math.min(120, Math.max(64, bounds.height * 0.11));
    const scale = Math.min(
      (bounds.width - paddingX * 2) / doc.canvas.width,
      (bounds.height - paddingY * 2 - 28) / doc.canvas.height,
      1.7
    );
    zoom = clamp(scale, 0.04, 8);
    panX = (bounds.width - doc.canvas.width * zoom) / 2;
    panY = (bounds.height - doc.canvas.height * zoom) / 2 - 8;
    applyViewport();
    if (options.render !== false) updateSelectionOverlay();
  }

  function applyViewport() {
    if (!els.worldGroup) return;
    els.worldGroup.setAttribute('transform', `translate(${round(panX, 3)} ${round(panY, 3)}) scale(${round(zoom, 5)})`);
    const gridSize = Math.max(8, 22 * zoom);
    els.canvasSurface.style.setProperty('--grid-size', `${gridSize}px`);
    els.canvasSurface.style.setProperty('--grid-x', `${round(panX, 2)}px`);
    els.canvasSurface.style.setProperty('--grid-y', `${round(panY, 2)}px`);
    els.zoomValue.textContent = `${Math.round(zoom * 100)}%`;
    const zoomStat = els.inspectorScroll.querySelector('[data-zoom-stat]');
    if (zoomStat) zoomStat.textContent = `${Math.round(zoom * 100)}%`;
    updateSelectionOverlay();
    if (borderCrop) renderBorderCropFrame();
  }

  function zoomAround(newZoom, clientX, clientY) {
    if (!els.canvasSurface) return;
    const rect = els.canvasSurface.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const before = screenToWorld({ x: localX, y: localY });
    zoom = clamp(newZoom, 0.04, 8);
    panX = localX - before.x * zoom;
    panY = localY - before.y * zoom;
    applyViewport();
  }

  function setZoomAtCenter(newZoom) {
    const rect = els.canvasSurface.getBoundingClientRect();
    zoomAround(newZoom, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  function fitSelection() {
    const nodes = selectedNodes();
    if (!nodes.length) {
      fitView();
      return;
    }
    const bounds = selectionWorldBounds(nodes);
    const viewport = els.canvasShell.getBoundingClientRect();
    if (!bounds.width || !bounds.height) {
      fitView();
      return;
    }
    const pad = 100;
    const scale = Math.min(
      (viewport.width - pad * 2) / bounds.width,
      (viewport.height - pad * 2 - 20) / bounds.height,
      4
    );
    zoom = clamp(scale, 0.05, 8);
    panX = viewport.width / 2 - (bounds.minX + bounds.width / 2) * zoom;
    panY = viewport.height / 2 - (bounds.minY + bounds.height / 2) * zoom;
    applyViewport();
  }

  function currentSelectionFrame() {
    const nodes = selectedNodes().filter((node) => node.visible !== false);
    if (!nodes.length) return null;
    let cornersWorld;
    let centerWorld;
    let single = null;
    if (nodes.length === 1) {
      single = nodes[0];
      const bounds = localBounds(single);
      cornersWorld = [
        { x: bounds.minX, y: bounds.minY },
        { x: bounds.maxX, y: bounds.minY },
        { x: bounds.maxX, y: bounds.maxY },
        { x: bounds.minX, y: bounds.maxY }
      ].map((point) => applyMatrix(single.matrix, point));
      centerWorld = applyMatrix(single.matrix, {
        x: (bounds.minX + bounds.maxX) / 2,
        y: (bounds.minY + bounds.maxY) / 2
      });
    } else {
      const bounds = selectionWorldBounds(nodes);
      cornersWorld = [
        { x: bounds.minX, y: bounds.minY },
        { x: bounds.maxX, y: bounds.minY },
        { x: bounds.maxX, y: bounds.maxY },
        { x: bounds.minX, y: bounds.maxY }
      ];
      centerWorld = {
        x: (bounds.minX + bounds.maxX) / 2,
        y: (bounds.minY + bounds.maxY) / 2
      };
    }
    const corners = cornersWorld.map(worldToScreen);
    const center = worldToScreen(centerWorld);
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const handles = {
      nw: corners[0],
      ne: corners[1],
      se: corners[2],
      sw: corners[3],
      n: mid(corners[0], corners[1]),
      e: mid(corners[1], corners[2]),
      s: mid(corners[2], corners[3]),
      w: mid(corners[3], corners[0])
    };
    return {
      nodes,
      corners,
      handles,
      center,
      centerWorld,
      topMid: handles.n,
      single,
      locked: nodes.some((node) => node.locked),
      widthWorld: single ? localBounds(single).width : selectionWorldBounds(nodes).width,
      heightWorld: single ? localBounds(single).height : selectionWorldBounds(nodes).height
    };
  }

  function cursorForVector(dx, dy) {
    let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angle < 0) angle += 360;
    const index = Math.round(angle / 45) % 8;
    return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][index];
  }

  function updateSelectionOverlay() {
    if (!doc) return;
    els.overlayGroup.innerHTML = '';
    els.handlesLayer.innerHTML = '';

    if (activeTool === 'select') {
      const frame = currentSelectionFrame();
      if (frame) {
        const points = frame.corners.map((point) => `${round(point.x, 2)},${round(point.y, 2)}`).join(' ');
        const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        const halo = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        halo.setAttribute('class', 'selection-halo');
        halo.setAttribute('points', points);
        const outline = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        outline.setAttribute('class', `selection-frame${frame.nodes.length > 1 ? ' is-multi' : ''}${frame.locked ? ' is-locked' : ''}`);
        outline.setAttribute('points', points);
        if (frame.locked) outline.style.stroke = '#9a9daa';
        group.append(halo, outline);

        if (!frame.locked) {
          const outwardRaw = {
            x: frame.topMid.x - frame.center.x,
            y: frame.topMid.y - frame.center.y
          };
          const outwardLength = Math.hypot(outwardRaw.x, outwardRaw.y) || 1;
          const outward = { x: outwardRaw.x / outwardLength, y: outwardRaw.y / outwardLength };
          const rotationPoint = {
            x: frame.topMid.x + outward.x * 31,
            y: frame.topMid.y + outward.y * 31
          };
          const stem = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          stem.setAttribute('class', 'rotation-stem');
          stem.setAttribute('x1', round(frame.topMid.x, 2));
          stem.setAttribute('y1', round(frame.topMid.y, 2));
          stem.setAttribute('x2', round(rotationPoint.x, 2));
          stem.setAttribute('y2', round(rotationPoint.y, 2));
          group.append(stem);
          const rotateButton = document.createElement('button');
          rotateButton.type = 'button';
          rotateButton.className = 'rotate-handle';
          rotateButton.dataset.handle = 'rotate';
          rotateButton.title = '拖动旋转 · 按住 Shift 吸附 15°';
          rotateButton.setAttribute('aria-label', '旋转所选图形');
          rotateButton.tabIndex = -1;
          rotateButton.style.left = `${rotationPoint.x}px`;
          rotateButton.style.top = `${rotationPoint.y}px`;
          rotateButton.style.transform = 'translate(-50%, -50%)';
          rotateButton.innerHTML = '<svg class="icon"><use href="#i-rotate"></use></svg>';
          els.handlesLayer.append(rotateButton);
        }
        els.overlayGroup.append(group);

        if (!frame.locked) {
          for (const [key, point] of Object.entries(frame.handles)) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'handle';
            button.dataset.handle = key;
            button.title = key === 'n' || key === 's' ? '拉伸高度' : key === 'e' || key === 'w' ? '拉伸宽度' : '拉伸图形';
            button.setAttribute('aria-label', `调整${key}`);
            button.tabIndex = -1;
            button.style.left = `${point.x}px`;
            button.style.top = `${point.y}px`;
            button.style.transform = 'translate(-50%, -50%)';
            button.style.cursor = cursorForVector(point.x - frame.center.x, point.y - frame.center.y);
            els.handlesLayer.append(button);
          }
        }
      }
    }

    if (drag && drag.kind === 'marquee' && drag.marquee) {
      const marquee = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      marquee.setAttribute('class', 'marquee');
      marquee.setAttribute('x', round(drag.marquee.x, 2));
      marquee.setAttribute('y', round(drag.marquee.y, 2));
      marquee.setAttribute('width', round(drag.marquee.width, 2));
      marquee.setAttribute('height', round(drag.marquee.height, 2));
      els.overlayGroup.append(marquee);
    }

    updateArtboardBadge();
  }

  function updateArtboardBadge() {
    if (!els.artboardBadge) return;
    const point = worldToScreen({ x: 0, y: 0 });
    const rect = els.canvasSurface.getBoundingClientRect();
    const top = point.y - 33;
    els.artboardBadgeSize.textContent = `${Math.round(doc.canvas.width)} × ${Math.round(doc.canvas.height)}`;
    if (point.x < 3 || point.x > rect.width - 120 || top < 2 || top > rect.height - 34) {
      els.artboardBadge.hidden = true;
      return;
    }
    els.artboardBadge.hidden = false;
    els.artboardBadge.style.left = `${round(point.x, 1)}px`;
    els.artboardBadge.style.top = `${round(top, 1)}px`;
  }

  function updateLiveInspector() {
    const nodes = selectedNodes();
    if (nodes.length !== 1) return;
    const info = nodeDisplayInfo(nodes[0]);
    const values = {
      x: formatNumber(info.centerX),
      y: formatNumber(info.centerY),
      width: formatNumber(info.width),
      height: formatNumber(info.height),
      rotation: formatNumber(info.rotation)
    };
    for (const [key, value] of Object.entries(values)) {
      const input = els.inspectorScroll.querySelector(`input[data-prop="${key}"]`);
      if (input && document.activeElement !== input) input.value = value;
    }
  }

  function showSizeBadge(clientX, clientY, text) {
    if (!els.sizeBadge) return;
    const rect = els.canvasSurface.getBoundingClientRect();
    els.sizeBadge.hidden = false;
    els.sizeBadge.textContent = text;
    els.sizeBadge.style.left = `${round(clientX - rect.left, 1)}px`;
    els.sizeBadge.style.top = `${round(clientY - rect.top, 1)}px`;
  }

  function hideSizeBadge() {
    if (els.sizeBadge) els.sizeBadge.hidden = true;
  }

  function showAngleBadge(clientX, clientY, text) {
    if (!els.angleBadge) return;
    const rect = els.canvasSurface.getBoundingClientRect();
    els.angleBadge.hidden = false;
    els.angleBadge.textContent = text;
    els.angleBadge.style.left = `${round(clientX - rect.left, 1)}px`;
    els.angleBadge.style.top = `${round(clientY - rect.top, 1)}px`;
  }

  function hideAngleBadge() {
    if (els.angleBadge) els.angleBadge.hidden = true;
  }

  /* ------------------------------------------------------------------ *
   * Scene & chrome rendering
   * ------------------------------------------------------------------ */

  function renderScene() {
    if (!doc) return;
    const { width, height, background } = doc.canvas;
    els.artboardRect.setAttribute('width', String(width));
    els.artboardRect.setAttribute('height', String(height));
    els.artboardRect.setAttribute('fill', background);
    if (els.sceneDefs) els.sceneDefs.innerHTML = renderClipDefs(doc.nodes);
    els.sceneGroup.innerHTML = doc.nodes.map((node) => renderNodeMarkup(node, true)).join('');
  }

  function updateToolUI() {
    for (const button of els.toolButtons) {
      button.classList.toggle('is-active', button.dataset.tool === activeTool);
    }
    if (els.cropMenuBtn) {
      els.cropMenuBtn.classList.toggle('is-active', activeTool === 'crop' || activeTool === 'crop-shape' || activeTool === 'crop-shape-inverse');
    }
    els.canvasSurface.classList.toggle('is-drawing', activeTool !== 'select');
    els.canvasSurface.classList.toggle('is-shape-tool', SHAPE_TYPES.includes(activeTool));
    els.canvasSurface.classList.toggle('is-cropping', activeTool === 'crop' || activeTool === 'crop-shape' || activeTool === 'crop-shape-inverse');
    els.canvasSurface.dataset.tool = activeTool;
  }

  function updateChrome() {
    if (!doc) return;
    if (document.activeElement !== els.docName) els.docName.value = doc.name;
    document.title = `${doc.name} · 形构工坊`;
    const visibleNodes = mode === '3d' ? doc.scene3d.nodes : doc.nodes;
    els.layerCount.textContent = String(visibleNodes.length);
    els.artboardBadgeSize.textContent = `${Math.round(doc.canvas.width)} × ${Math.round(doc.canvas.height)}`;
    els.emptyState.classList.toggle('is-hidden', doc.nodes.length > 0);
    els.threeEmpty.classList.toggle('is-hidden', doc.scene3d.nodes.length > 0);
    els.zoomValue.textContent = `${Math.round(zoom * 100)}%`;
    updateHistoryUI();
    updateToolUI();
    updateModeChrome();
    updateArtboardBadge();
    if (mode === '3d') update3DStatus();
  }

  function renderAll() {
    if (!doc) return;
    const activeSelection = mode === '3d' ? selection3d : selection;
    const signature = activeSelection.join('|');
    const sameSelection = signature === lastSelectionSignature;
    const inspectorScrollTop = sameSelection ? els.inspectorScroll.scrollTop : 0;
    const layersScrollTop = els.layersList.scrollTop;
    renderScene();
    if (mode === '3d' && threeInitialized) rebuild3DScene();
    renderInspector();
    renderLayers();
    els.inspectorScroll.scrollTop = inspectorScrollTop;
    els.layersList.scrollTop = layersScrollTop;
    lastSelectionSignature = signature;
    applyViewport();
    updateChrome();
  }

  /* ------------------------------------------------------------------ *
   * Inspector rendering
   * ------------------------------------------------------------------ */

  function numericField(label, prop, value, options = {}) {
    const suffix = options.suffix !== undefined ? options.suffix : 'px';
    const step = options.step !== undefined ? options.step : 1;
    const min = options.min !== undefined ? ` min="${options.min}"` : '';
    const max = options.max !== undefined ? ` max="${options.max}"` : '';
    const data = options.data || `data-prop="${escapeAttr(prop)}"`;
    const prefix = options.prefix ? `<span class="prefix">${escapeHTML(options.prefix)}</span>` : '';
    return `
      <label class="field">
        <span class="field-label">${escapeHTML(label)}${options.hint ? `<span>${escapeHTML(options.hint)}</span>` : ''}</span>
        <span class="input-shell">
          ${prefix}
          <input type="number" ${data} value="${escapeAttr(formatNumber(value, options.places !== undefined ? options.places : 1))}" step="${step}"${min}${max} spellcheck="false">
          ${suffix ? `<span class="suffix">${escapeHTML(suffix)}</span>` : ''}
        </span>
      </label>`;
  }

  function colorRow(label, key, value) {
    const isNone = !value || value === 'none';
    const hex = isNone ? '无' : toHex6(value, '#FFFFFF');
    return `
      <div class="color-row">
        <span class="color-label"><span class="tiny-check" style="background:${isNone ? 'transparent' : escapeAttr(value)}"></span>${escapeHTML(label)}</span>
        <span class="color-control">
          <label class="swatch${isNone ? ' is-none' : ''}" style="--swatch:${isNone ? 'transparent' : escapeAttr(value)}" title="选择${escapeHTML(label)}颜色">
            <input type="color" data-color="${key}" value="${escapeAttr(toHex6(isNone ? '#FFFFFF' : value))}" aria-label="${escapeHTML(label)}颜色">
          </label>
          <input class="hex-input" type="text" data-hex="${key}" value="${escapeAttr(isNone ? '无' : hex)}" spellcheck="false" aria-label="${escapeHTML(label)}色值">
          <button type="button" class="none-toggle${isNone ? ' is-on' : ''}" data-action="${key}-none" title="切换无${escapeHTML(label)}">无</button>
        </span>
      </div>`;
  }

  function layerOrderButtons() {
    return `
      <div class="order-row">
        <button type="button" class="order-btn" data-action="order-front" title="置于顶层"><svg class="icon"><use href="#i-front"></use></svg>置顶</button>
        <button type="button" class="order-btn" data-action="order-up" title="上移一层"><svg class="icon"><use href="#i-arrow-up"></use></svg>上移</button>
        <button type="button" class="order-btn" data-action="order-down" title="下移一层"><svg class="icon"><use href="#i-arrow-down"></use></svg>下移</button>
        <button type="button" class="order-btn" data-action="order-back" title="置于底层"><svg class="icon"><use href="#i-back"></use></svg>置底</button>
      </div>`;
  }

  function alignButtons(targetLabel) {
    return `
      <div class="section-heading">对齐 <span class="heading-extra">${escapeHTML(targetLabel)}</span></div>
      <div class="align-row">
        <button type="button" class="align-btn" data-align="left" title="左对齐"><svg class="icon"><use href="#i-align-left"></use></svg></button>
        <button type="button" class="align-btn" data-align="center" title="水平居中"><svg class="icon"><use href="#i-align-center"></use></svg></button>
        <button type="button" class="align-btn" data-align="right" title="右对齐"><svg class="icon"><use href="#i-align-right"></use></svg></button>
        <button type="button" class="align-btn" data-align="top" title="上对齐"><svg class="icon"><use href="#i-align-top"></use></svg></button>
        <button type="button" class="align-btn" data-align="middle" title="垂直居中"><svg class="icon"><use href="#i-align-middle"></use></svg></button>
        <button type="button" class="align-btn" data-align="bottom" title="下对齐"><svg class="icon"><use href="#i-align-bottom"></use></svg></button>
      </div>`;
  }

  function nodeTypeDescription(node) {
    if (node.type === 'group') {
      return `组合 · ${(node.children || []).length} 个图形`;
    }
    if (node.type === 'poly') {
      return `路径 · ${(node.pts || []).length} 个点`;
    }
    return SHAPE_META[node.type] ? SHAPE_META[node.type].label : '图形';
  }

  function shapeSpecificSection(node) {
    if (node.type === 'rect') {
      return `
        <div class="inspector-section">
          <div class="section-heading">形态 <span class="heading-extra">圆角</span></div>
          <div class="option-row">
            <span>圆角半径</span>
            <span class="option-pill"><input type="number" data-prop="radius" value="${escapeAttr(formatNumber(node.radius, 0))}" min="0" max="5000" step="1"><span>px</span></span>
          </div>
        </div>`;
    }
    if (node.type === 'star') {
      return `
        <div class="inspector-section">
          <div class="section-heading">形态 <span class="heading-extra">星形</span></div>
          <div class="shape-options">
            <div class="option-row">
              <span>角数</span>
              <span class="option-pill"><input type="number" data-prop="points" value="${node.points}" min="3" max="24" step="1"><span>个</span></span>
            </div>
            <div class="range-row">
              <span class="range-label">内径</span>
              <input type="range" data-range="innerRatio" min="8" max="95" step="1" value="${Math.round(node.innerRatio * 100)}" style="--fill:${Math.round(((node.innerRatio - 0.08) / 0.87) * 100)}%">
              <span class="range-value">${Math.round(node.innerRatio * 100)}%</span>
            </div>
          </div>
        </div>`;
    }
    if (node.type === 'polygon') {
      return `
        <div class="inspector-section">
          <div class="section-heading">形态 <span class="heading-extra">正多边形</span></div>
          <div class="shape-options">
            <div class="option-row">
              <span>边数</span>
              <span class="option-pill"><input type="number" data-prop="sides" value="${node.sides}" min="3" max="24" step="1"><span>边</span></span>
            </div>
            <div class="option-pill" style="align-self:stretch;justify-content:center">
              ${[3, 5, 6, 8].map((n) => `<button type="button" data-sides="${n}" class="${node.sides === n ? 'is-active' : ''}">${n} 边</button>`).join('')}
            </div>
          </div>
        </div>`;
    }
    return '';
  }

  function renderSingleInspector(node) {
    const info = nodeDisplayInfo(node);
    const fillNone = node.fill === 'none';
    const strokeNone = node.stroke === 'none';
    const childCount = (node.children || []).length;
    const actionLabel = node.type === 'group' ? '取消组合' : '居中到画板';
    const actionIcon = node.type === 'group' ? 'i-ungroup' : 'i-align-center';
    const appearanceSection = node.type === 'group' ? `
      <div class="inspector-section">
        <div class="section-heading">外观 <span class="heading-extra">组合整体</span></div>
        <div class="field-grid">
          ${numericField('不透明度', 'opacity', node.opacity * 100, { suffix: '%', min: 0, max: 100, step: 1 })}
        </div>
        <div class="inspector-note" style="margin-top:10px">
          <svg class="icon"><use href="#i-group"></use></svg>
          <span>组合内部的填充与描边请在取消组合后分别编辑；不透明度会作用于整个组合。</span>
        </div>
      </div>` : `
      <div class="inspector-section">
        <div class="section-heading">外观 <span class="heading-extra">填充与描边</span></div>
        ${colorRow('填充', 'fill', fillNone ? 'none' : node.fill)}
        ${colorRow('描边', 'stroke', strokeNone ? 'none' : node.stroke)}
        <div class="field-grid" style="margin-top:9px">
          ${numericField('描边宽度', 'strokeWidth', node.strokeWidth, { min: 0, max: 200, step: 0.5, places: 1 })}
          <div class="field">
            <span class="field-label">混合</span>
            <span class="input-shell"><span class="prefix">◐</span><input type="number" data-prop="opacity" value="${Math.round(node.opacity * 100)}" min="0" max="100" step="1"><span class="suffix">%</span></span>
          </div>
        </div>
      </div>`;
    return `
      <div class="selection-head">
        <div class="selection-icon${node.type === 'group' ? ' is-group' : ''}">
          <svg class="icon"><use href="#${node.type === 'group' ? 'i-group' : SHAPE_META[node.type].icon}"></use></svg>
        </div>
        <div class="selection-title">
          <input class="selection-name" type="text" data-name="node" value="${escapeAttr(node.name)}" maxlength="48" spellcheck="false" aria-label="图层名称">
          <span class="selection-type">${escapeHTML(nodeTypeDescription(node))}${node.locked ? ' · 已锁定' : ''}</span>
        </div>
        <button type="button" class="icon-btn" data-action="delete" title="删除所选 (Del)" aria-label="删除所选">
          <svg class="icon"><use href="#i-trash"></use></svg>
        </button>
      </div>

      <div class="inspector-section">
        <div class="section-heading">
          <span>变换</span>
          <button type="button" class="mini-btn${aspectLocked ? ' is-on' : ''}" data-action="toggle-aspect" title="锁定宽高比">
            <svg class="icon" style="width:12px;height:12px;display:inline-block;vertical-align:-2px;margin-right:2px"><use href="#i-link"></use></svg>${aspectLocked ? '已锁定' : '等比'}
          </button>
        </div>
        <div class="field-grid">
          ${numericField('X', 'x', info.centerX)}
          ${numericField('Y', 'y', info.centerY)}
          ${numericField('W', 'width', info.width, { hint: '宽' })}
          ${numericField('H', 'height', info.height, { hint: '高' })}
        </div>
        <div class="rotation-row">
          <label class="field">
            <span class="field-label">旋转</span>
            <span class="input-shell"><input type="number" data-prop="rotation" value="${escapeAttr(formatNumber(info.rotation))}" step="1"><span class="suffix">°</span></span>
          </label>
          <div class="field">
            <span class="field-label">快速角度</span>
            <div class="rotation-quick">
              <button type="button" class="mini-btn" data-rotate="0">0°</button>
              <button type="button" class="mini-btn" data-rotate="90">90°</button>
              <button type="button" class="mini-btn" data-rotate="180">180°</button>
            </div>
          </div>
        </div>
      </div>

      ${appearanceSection}

      ${shapeSpecificSection(node)}

      <div class="inspector-section">
        <div class="section-heading">层级 <span class="heading-extra">${doc.nodes.findIndex((item) => item.id === node.id) + 1} / ${doc.nodes.length}</span></div>
        ${layerOrderButtons()}
      </div>

      <div class="inspector-section">
        ${alignButtons(node.type === 'group' && childCount ? '相对于画板' : '相对于画板')}
      </div>

      <div class="inspector-section">
        <div class="section-heading">操作</div>
        <div class="action-grid">
          <button type="button" class="action-btn" data-action="duplicate"><svg class="icon"><use href="#i-copy"></use></svg>复制</button>
          <button type="button" class="action-btn" data-action="fit-selection"><svg class="icon"><use href="#i-fit"></use></svg>聚焦所选</button>
          <button type="button" class="action-btn${node.type === 'group' ? ' is-accent' : ''}" data-action="${node.type === 'group' ? 'ungroup' : 'center-canvas'}"><svg class="icon"><use href="#${actionIcon}"></use></svg>${actionLabel}</button>
          <button type="button" class="action-btn" data-action="save-template"><svg class="icon"><use href="#i-template"></use></svg>存为模板</button>
          <button type="button" class="action-btn" data-action="crop-border" title="拖动外边框向内，保留框内部分"><svg class="icon"><use href="#i-crop"></use></svg>裁剪</button>
          ${(Array.isArray(node.clips) && node.clips.length) || nodeShapeClips(node).length ? `<button type="button" class="action-btn" data-action="clear-clip"><svg class="icon"><use href="#i-crop"></use></svg>取消裁剪</button>` : ''}
          <button type="button" class="action-btn is-danger" data-action="delete"><svg class="icon"><use href="#i-trash"></use></svg>删除</button>
        </div>
      </div>`;
  }

  function renderMultiInspector(nodes) {
    const bounds = selectionWorldBounds(nodes);
    return `
      <div class="selection-head">
        <div class="selection-icon is-group"><svg class="icon"><use href="#i-group"></use></svg></div>
        <div class="selection-title">
          <span class="selection-name" style="pointer-events:none">已选择 ${nodes.length} 个对象</span>
          <span class="selection-type">Ctrl / Shift 点击增减选择 · Ctrl+G 组合</span>
        </div>
        <button type="button" class="icon-btn" data-action="delete" title="删除所选" aria-label="删除所选">
          <svg class="icon"><use href="#i-trash"></use></svg>
        </button>
      </div>

      <div class="inspector-section">
        <div class="section-heading">选区</div>
        <div class="stat-row">
          <div class="stat"><strong>${nodes.length}</strong><span>对象</span></div>
          <div class="stat"><strong>${Math.round(bounds.width)}</strong><span>宽度 px</span></div>
          <div class="stat"><strong>${Math.round(bounds.height)}</strong><span>高度 px</span></div>
        </div>
        <div class="inspector-note" style="margin-top:11px">
          <svg class="icon"><use href="#i-pointer-plus"></use></svg>
          <span>拖动任意选中图形可整体移动；拖动四周手柄可整体缩放，拖动上方圆形手柄可旋转。</span>
        </div>
      </div>

      <div class="inspector-section">${alignButtons('相对于所选')}</div>

      <div class="inspector-section">
        <div class="section-heading">操作</div>
        <div class="action-grid">
          <button type="button" class="action-btn is-accent" data-action="group"><svg class="icon"><use href="#i-group"></use></svg>组合</button>
          <button type="button" class="action-btn" data-action="duplicate"><svg class="icon"><use href="#i-copy"></use></svg>复制所选</button>
          <button type="button" class="action-btn" data-action="fit-selection"><svg class="icon"><use href="#i-fit"></use></svg>聚焦所选</button>
          <button type="button" class="action-btn" data-action="save-template"><svg class="icon"><use href="#i-template"></use></svg>存为模板</button>
          <button type="button" class="action-btn" data-action="merge-template" title="将所选图形组合为一个整体并保存到自定义模板"><svg class="icon"><use href="#i-template"></use></svg>合并为整体</button>
          <button type="button" class="action-btn" data-action="crop-border" title="拖动外边框向内，保留框内部分"><svg class="icon"><use href="#i-crop"></use></svg>裁剪</button>
          ${nodes.some((item) => (Array.isArray(item.clips) && item.clips.length) || nodeShapeClips(item).length) ? `<button type="button" class="action-btn" data-action="clear-clip"><svg class="icon"><use href="#i-crop"></use></svg>取消裁剪</button>` : ''}
          <button type="button" class="action-btn is-danger" data-action="delete"><svg class="icon"><use href="#i-trash"></use></svg>删除所选</button>
        </div>
      </div>

      <div class="inspector-section">
        <div class="section-heading">提示</div>
        <div class="inspector-note">
          <svg class="icon"><use href="#i-group"></use></svg>
          <span>组合后图形会作为一个整体移动、缩放和旋转；随时可以取消组合，继续单独编辑。</span>
        </div>
      </div>`;
  }

  function renderWelcomeInspector() {
    const nodes = doc.nodes;
    const shapes = countShapes(nodes);
    const groups = countGroups(nodes);
    return `
      <div class="welcome-head">
        <span class="welcome-kicker">CREATE FREELY</span>
        <h2>把形状，组成作品</h2>
        <p>选择左侧的基础图形开始创作，所有变换与组合都会保留为可编辑属性。</p>
      </div>

      <div class="inspector-section">
        <div class="section-heading">画板</div>
        <div class="canvas-fields">
          <label class="field">
            <span class="field-label">宽度</span>
            <span class="input-shell"><input type="number" data-canvas="width" value="${Math.round(doc.canvas.width)}" min="100" max="8000" step="1"><span class="suffix">px</span></span>
          </label>
          <label class="field">
            <span class="field-label">高度</span>
            <span class="input-shell"><input type="number" data-canvas="height" value="${Math.round(doc.canvas.height)}" min="100" max="8000" step="1"><span class="suffix">px</span></span>
          </label>
        </div>
        <div class="color-row" style="margin-top:9px">
          <span class="color-label"><span class="tiny-check" style="background:${escapeAttr(doc.canvas.background)}"></span>背景</span>
          <span class="color-control">
            <label class="swatch" style="--swatch:${escapeAttr(doc.canvas.background)}" title="画板背景色">
              <input type="color" data-canvas-color="background" value="${escapeAttr(toHex6(doc.canvas.background, '#FFFFFF'))}" aria-label="画板背景色">
            </label>
            <input class="hex-input" type="text" data-canvas-hex="background" value="${escapeAttr(toHex6(doc.canvas.background, '#FFFFFF'))}" spellcheck="false" aria-label="画板背景色值">
          </span>
        </div>
        <div class="canvas-presets">
          <button type="button" data-preset="1200x800">1200 × 800</button>
          <button type="button" data-preset="1080x1080">方形 1080</button>
          <button type="button" data-preset="1080x1350">竖版 4:5</button>
          <button type="button" data-preset="1920x1080">横版 16:9</button>
        </div>
        <div class="canvas-meta"><span>画板尺寸修改不会缩放已有图形</span><button type="button" class="mini-btn" data-action="fit-view">适应画板</button></div>
      </div>

      <div class="inspector-section">
        <div class="section-heading">作品概览</div>
        <div class="stat-row">
          <div class="stat"><strong>${shapes}</strong><span>基础图形</span></div>
          <div class="stat"><strong>${groups}</strong><span>组合</span></div>
          <div class="stat"><strong data-zoom-stat>${Math.round(zoom * 100)}%</strong><span>画布缩放</span></div>
        </div>
      </div>

      <div class="inspector-section">
        <div class="section-heading">开始</div>
        <div class="empty-inspector-tip">
          <svg class="icon"><use href="#i-pointer-plus"></use></svg>
          <span>按 <b>R</b> / <b>O</b> / <b>S</b> 快速切换图形工具，在画板上拖动即可绘制；按住 <b>Shift</b> 绘制正方形与正圆。</span>
        </div>
        <div class="action-grid" style="margin-top:9px">
          <button type="button" class="action-btn" data-action="load-example"><svg class="icon"><use href="#i-shapes"></use></svg>载入示例</button>
          <button type="button" class="action-btn" data-action="select-all"><svg class="icon"><use href="#i-select"></use></svg>全选图层</button>
          <button type="button" class="action-btn" data-action="fit-view"><svg class="icon"><use href="#i-fit"></use></svg>适应画板</button>
          <button type="button" class="action-btn" data-action="open-help"><svg class="icon"><use href="#i-help"></use></svg>快捷键</button>
        </div>
      </div>`;
  }

  function renderInspector() {
    if (!doc) return;
    if (mode === '3d') {
      render3DInspector();
      return;
    }
    const nodes = selectedNodes();
    if (!nodes.length) {
      els.inspectorScroll.innerHTML = renderWelcomeInspector();
    } else if (nodes.length === 1) {
      els.inspectorScroll.innerHTML = renderSingleInspector(nodes[0]);
    } else {
      els.inspectorScroll.innerHTML = renderMultiInspector(nodes);
    }
  }

  /* ------------------------------------------------------------------ *
   * Layers panel
   * ------------------------------------------------------------------ */

  function layerRow(node, index) {
    const selected = selection.includes(node.id);
    const icon = node.type === 'group' ? 'i-group' : (SHAPE_META[node.type] ? SHAPE_META[node.type].icon : 'i-rect');
    const badge = node.type === 'group' ? `<span class="layer-badge">${(node.children || []).length}</span>` : '';
    return `
      <div class="layer-row${selected ? ' is-selected' : ''}${node.visible === false ? ' is-hidden' : ''}" data-layer-id="${escapeAttr(node.id)}" draggable="true" title="${escapeAttr(node.name)}">
        <span class="layer-grip" aria-hidden="true"><span class="grip-dots"></span></span>
        <span class="layer-main">
          <span class="layer-icon"><svg class="icon"><use href="#${icon}"></use></svg></span>
          <span class="layer-name">${escapeHTML(node.name)}</span>
          ${badge}
        </span>
        <button type="button" class="layer-action${node.visible === false ? ' is-on' : ''}" data-layer-action="visible" title="${node.visible === false ? '显示图层' : '隐藏图层'}" aria-label="${node.visible === false ? '显示图层' : '隐藏图层'}">
          <svg class="icon"><use href="#${node.visible === false ? 'i-eye-off' : 'i-eye'}"></use></svg>
        </button>
        <button type="button" class="layer-action${node.locked ? ' is-locked' : ''}" data-layer-action="locked" title="${node.locked ? '解锁图层' : '锁定图层'}" aria-label="${node.locked ? '解锁图层' : '锁定图层'}">
          <svg class="icon"><use href="#${node.locked ? 'i-lock' : 'i-unlock'}"></use></svg>
        </button>
      </div>`;
  }

  function renderLayers() {
    if (!doc) return;
    if (mode === '3d') {
      render3DLayers();
      return;
    }
    els.layersFoot.textContent = '拖动图层调整顺序 · 双击名称重命名';
    els.layerCount.textContent = String(doc.nodes.length);
    if (!doc.nodes.length) {
      els.layersList.innerHTML = `
        <div class="layer-empty">
          <svg class="icon"><use href="#i-shapes"></use></svg>
          <span>还没有图层<br>从左侧添加一个图形吧</span>
        </div>`;
      return;
    }
    const rows = [...doc.nodes].reverse().map((node, index) => layerRow(node, index)).join('');
    els.layersList.innerHTML = rows;
  }

  /* ------------------------------------------------------------------ *
   * Selection helpers
   * ------------------------------------------------------------------ */

  function setSelection(ids, options = {}) {
    const next = options.additive ? [...new Set([...selection, ...ids])] : [...new Set(ids)];
    selection = sanitizeSelection(next);
    if (activeTool !== 'select' && selection.length) {
      activeTool = 'select';
      updateToolUI();
    }
    renderAll();
  }

  function toggleSelection(id) {
    if (selection.includes(id)) {
      selection = selection.filter((entry) => entry !== id);
    } else {
      selection = [...selection, id];
    }
    selection = sanitizeSelection(selection);
    renderAll();
  }

  function selectAll() {
    flushPendingNudge();
    selection = doc.nodes.filter((node) => node.visible !== false && !node.locked).map((node) => node.id);
    activeTool = 'select';
    renderAll();
  }

  /* ------------------------------------------------------------------ *
   * Commands
   * ------------------------------------------------------------------ */

  function setTool(tool, options = {}) {
    if (!['select', 'crop', 'crop-shape', 'crop-shape-inverse', ...SHAPE_TYPES].includes(tool)) return;
    flushPendingNudge();
    if (borderCrop) cancelBorderCrop();
    if (drag) return;
    closeMenus();
    if (tool === 'crop' || tool === 'crop-shape' || tool === 'crop-shape-inverse') {
      const croppable = selectedNodes().some((node) => node.visible !== false && !node.locked);
      if (!croppable) {
        toast('请先选择要裁剪的图形', 'default', 2000);
        return;
      }
    }
    const wasDrawingTool = activeTool !== 'select';
    activeTool = tool;
    if (tool !== 'select' && tool !== 'crop' && tool !== 'crop-shape' && tool !== 'crop-shape-inverse' && selection.length && !options.keepSelection) {
      selection = [];
    }
    if (tool === 'crop-shape') {
      toast('请点击一个图形作为保留范围', 'default', 2200);
    } else if (tool === 'crop-shape-inverse') {
      toast('请点击一个图形作为要裁去的范围', 'default', 2200);
    }
    if (tool === 'select' && wasDrawingTool) {
      // Selecting the selection tool should not discard the current selection.
    }
    updateToolUI();
    if (tool !== 'select') {
      renderInspector();
      renderLayers();
      updateHistoryUI();
    }
    updateSelectionOverlay();
    updateChrome();
  }

  function defaultSizeFor(type) {
    switch (type) {
      case 'rect': return { width: 190, height: 140 };
      case 'ellipse': return { width: 170, height: 170 };
      case 'triangle': return { width: 180, height: 160 };
      case 'star': return { width: 180, height: 180 };
      case 'polygon': return { width: 180, height: 180 };
      default: return { width: 160, height: 160 };
    }
  }

  function addShape(type, center = null) {
    if (!SHAPE_TYPES.includes(type)) return;
    const size = defaultSizeFor(type);
    const offset = (doc.nodes.length % 5) * 12;
    const cx = center ? center.x : doc.canvas.width / 2 + offset;
    const cy = center ? center.y : doc.canvas.height / 2 + offset;
    runChange(() => {
      const node = createShapeNode(type, {
        width: size.width,
        height: size.height,
        x: cx,
        y: cy,
        fill: nextPaletteColor()
      });
      doc.nodes.push(node);
      selection = [node.id];
      activeTool = 'select';
    });
  }

  function deleteSelection() {
    const nodes = selectedNodes();
    if (!nodes.length) return;
    runChange(() => {
      const ids = new Set(selection);
      doc.nodes = doc.nodes.filter((node) => !ids.has(node.id));
      selection = [];
    });
    hideSizeBadge();
    hideAngleBadge();
  }

  function duplicateSelection() {
    const nodes = selectedNodes();
    if (!nodes.length) return;
    runChange(() => {
      const clones = [];
      for (const node of nodes) {
        const clone = deepClone(node);
        reassignIds(clone);
        clone.name = uniqueCopyName(node.name);
        clone.matrix = [...clone.matrix];
        clone.matrix[4] += 24;
        clone.matrix[5] += 24;
        clones.push(clone);
        doc.nodes.push(clone);
      }
      selection = clones.map((node) => node.id);
    });
    toast(`已复制 ${nodes.length} 个对象`, 'success', 1800);
  }

  function uniqueCopyName(base, names = getAllNames()) {
    let candidate = `${base} 副本`;
    let index = 2;
    while (names.has(candidate)) {
      candidate = `${base} 副本 ${index}`;
      index += 1;
    }
    return candidate;
  }

  function copySelection2D() {
    if (mode !== '2d') return;
    const nodes = selectedNodes();
    if (!nodes.length) {
      toast('请先选择要复制的图层', 'default', 1800);
      return;
    }
    clipboard2D = { nodes: nodes.map(deepClone) };
    toast(`已复制 ${nodes.length} 个图层`, 'success', 1600);
  }

  function cutSelection2D() {
    if (mode !== '2d') return;
    const nodes = selectedNodes();
    if (!nodes.length) {
      toast('请先选择要剪切的图层', 'default', 1800);
      return;
    }
    clipboard2D = { nodes: nodes.map(deepClone) };
    runChange(() => {
      const ids = new Set(selection);
      doc.nodes = doc.nodes.filter((node) => !ids.has(node.id));
      selection = [];
    });
    hideSizeBadge();
    hideAngleBadge();
    toast(`已剪切 ${nodes.length} 个图层`, 'success', 1600);
  }

  function pasteClipboard2D() {
    if (mode !== '2d') return;
    if (!clipboard2D || !clipboard2D.nodes.length) {
      toast('剪贴板为空', 'default', 1600);
      return;
    }
    runChange(() => {
      const reserved = getAllNames();
      const clones = [];
      for (const node of clipboard2D.nodes) {
        const clone = deepClone(node);
        reassignIds(clone);
        clone.name = uniqueCopyName(node.name, reserved);
        reserved.add(clone.name);
        clone.matrix = [...clone.matrix];
        doc.nodes.push(clone);
        clones.push(clone);
      }
      const bounds = selectionWorldBounds(clones);
      const center = viewportCenterWorld();
      const dx = center.x - (bounds.minX + bounds.maxX) / 2;
      const dy = center.y - (bounds.minY + bounds.maxY) / 2;
      for (const clone of clones) {
        clone.matrix[4] += dx;
        clone.matrix[5] += dy;
      }
      selection = clones.map((clone) => clone.id);
      activeTool = 'select';
    });
    toast(`已粘贴 ${clipboard2D.nodes.length} 个图层`, 'success', 1800);
  }

  function reassignIds(node) {
    node.id = uid(node.type === 'group' ? 'g' : 'n');
    if (node.type === 'group' && Array.isArray(node.children)) {
      for (const child of node.children) reassignIds(child);
    }
  }

  function groupSelection() {
    const nodes = selectedNodes();
    if (nodes.length < 2) return;
    runChange(() => {
      const ordered = [...doc.nodes].filter((node) => selection.includes(node.id));
      if (ordered.length < 2) return;
      const maxIndex = Math.max(...ordered.map((node) => doc.nodes.indexOf(node)));
      const bounds = selectionWorldBounds(ordered);
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;
      const children = ordered.map((node) => {
        const clone = deepClone(node);
        clone.matrix = multiply(translation(-cx, -cy), node.matrix);
        return clone;
      });
      const group = createGroupNode(children, nextNodeName('group'));
      group.matrix = translation(cx, cy);
      const selectedSet = new Set(ordered.map((node) => node.id));
      const beforeIndexCount = doc.nodes.slice(0, maxIndex + 1).filter((node) => !selectedSet.has(node.id)).length;
      doc.nodes = doc.nodes.filter((node) => !selectedSet.has(node.id));
      doc.nodes.splice(clamp(beforeIndexCount, 0, doc.nodes.length), 0, group);
      selection = [group.id];
    });
    toast('已组合为一个整体', 'success', 1600);
  }

  function ungroupSelection() {
    const groups = selectedNodes().filter((node) => node.type === 'group');
    if (!groups.length) return;
    runChange(() => {
      const newSelection = [];
      for (const group of groups) {
        const groupIndex = doc.nodes.findIndex((node) => node.id === group.id);
        if (groupIndex < 0) continue;
        const children = (group.children || []).map((child) => {
          const clone = deepClone(child);
          clone.matrix = multiply(group.matrix, child.matrix);
          clone.opacity = clamp((clone.opacity || 1) * (group.opacity === undefined ? 1 : group.opacity), 0, 1);
          if (group.visible === false) clone.visible = false;
          if (group.locked) clone.locked = true;
          if (!clone.name || !clone.name.trim()) clone.name = nextNodeName(clone.type, doc.nodes);
          newSelection.push(clone.id);
          return clone;
        });
        doc.nodes.splice(groupIndex, 1, ...children);
        for (let index = 0; index < children.length; index += 1) {
          if (doc.nodes[groupIndex + index] !== children[index]) doc.nodes.splice(groupIndex + index, 0, children[index]);
        }
      }
      doc.nodes = doc.nodes.filter((node) => node.type !== 'group' || (node.children || []).length > 0);
      selection = newSelection.filter((id) => doc.nodes.some((node) => node.id === id));
    });
    toast('已拆分为独立图形', 'success', 1600);
  }

  function centerSelectionToCanvas() {
    const nodes = selectedNodes();
    if (!nodes.length) return;
    runChange(() => {
      const bounds = selectionWorldBounds(nodes);
      const dx = doc.canvas.width / 2 - (bounds.minX + bounds.maxX) / 2;
      const dy = doc.canvas.height / 2 - (bounds.minY + bounds.maxY) / 2;
      for (const node of nodes) {
        node.matrix[4] += dx;
        node.matrix[5] += dy;
      }
    });
  }

  function orderSelection(mode) {
    if (!selection.length) return;
    runChange(() => {
      const selectedSet = new Set(selection);
      const selected = doc.nodes.filter((node) => selectedSet.has(node.id));
      const rest = doc.nodes.filter((node) => !selectedSet.has(node.id));
      if (mode === 'front') {
        doc.nodes = [...rest, ...selected];
      } else if (mode === 'back') {
        doc.nodes = [...selected, ...rest];
      } else if (mode === 'up') {
        const copy = [...doc.nodes];
        for (let index = copy.length - 2; index >= 0; index -= 1) {
          if (selectedSet.has(copy[index].id) && !selectedSet.has(copy[index + 1].id)) {
            [copy[index], copy[index + 1]] = [copy[index + 1], copy[index]];
          }
        }
        doc.nodes = copy;
      } else if (mode === 'down') {
        const copy = [...doc.nodes];
        for (let index = 1; index < copy.length; index += 1) {
          if (selectedSet.has(copy[index].id) && !selectedSet.has(copy[index - 1].id)) {
            [copy[index], copy[index - 1]] = [copy[index - 1], copy[index]];
          }
        }
        doc.nodes = copy;
      }
    });
  }

  function alignSelection(mode) {
    const nodes = selectedNodes();
    if (!nodes.length) return;
    runChange(() => {
      if (nodes.length === 1) {
        const node = nodes[0];
        const bounds = nodeWorldBounds(node);
        const dx = mode === 'left' ? -bounds.minX
          : mode === 'right' ? doc.canvas.width - bounds.maxX
            : mode === 'center' ? doc.canvas.width / 2 - (bounds.minX + bounds.maxX) / 2
              : 0;
        const dy = mode === 'top' ? -bounds.minY
          : mode === 'bottom' ? doc.canvas.height - bounds.maxY
            : mode === 'middle' ? doc.canvas.height / 2 - (bounds.minY + bounds.maxY) / 2
              : 0;
        node.matrix[4] += dx;
        node.matrix[5] += dy;
        return;
      }
      const bounds = selectionWorldBounds(nodes);
      for (const node of nodes) {
        const b = nodeWorldBounds(node);
        const dx = mode === 'left' ? bounds.minX - b.minX
          : mode === 'right' ? bounds.maxX - b.maxX
            : mode === 'center' ? (bounds.minX + bounds.maxX) / 2 - (b.minX + b.maxX) / 2
              : 0;
        const dy = mode === 'top' ? bounds.minY - b.minY
          : mode === 'bottom' ? bounds.maxY - b.maxY
            : mode === 'middle' ? (bounds.minY + bounds.maxY) / 2 - (b.minY + b.maxY) / 2
              : 0;
        node.matrix[4] += dx;
        node.matrix[5] += dy;
      }
    });
  }

  function tidyLayers() {
    if (!doc.nodes.length) {
      toast('当前作品还没有图层', 'default', 1800);
      return;
    }
    let removed = 0;
    runChange(() => {
      const cleanNodes = (nodes) => nodes
        .filter((node) => {
          if (node.type === 'group') {
            node.children = cleanNodes(node.children || []);
            if (!node.children.length) {
              removed += 1;
              return false;
            }
          }
          return true;
        });
      doc.nodes = cleanNodes(doc.nodes);
      selection = sanitizeSelection(selection);
    });
    if (removed === 0) toast('图层已经很整洁了', 'success', 1600);
    else toast(`已清理 ${removed} 个空组合`, 'success', 1800);
  }

  /* ------------------------------------------------------------------ *
   * Example composition
   * ------------------------------------------------------------------ */

  function exampleNode(type, options, name) {
    return createShapeNode(type, { ...options, name, namesFrom: [] });
  }

  function makeExampleGroup(children, name) {
    const bounds = boundsFromPoints(children.flatMap((node) => nodeWorldCorners(node)));
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    const relative = children.map((node) => {
      const clone = deepClone(node);
      clone.matrix = multiply(translation(-cx, -cy), node.matrix);
      return clone;
    });
    const group = createGroupNode(relative, name, translation(cx, cy));
    return group;
  }

  function buildExampleDocument() {
    const background = '#F4F0E6';
    const dark = '#242C48';
    const coral = '#FF7D5E';
    const teal = '#1FB39A';
    const amber = '#F2B441';
    const cream = '#EDE4D2';

    const backRect = exampleNode('rect', {
      width: 330, height: 520, x: 430, y: 390, radius: 165, fill: dark, rotation: 0
    }, '深色立柱');
    backRect.matrix = multiply(translation(430, 390), rotation(-7));

    const triangle = exampleNode('triangle', {
      width: 280, height: 255, x: 570, y: 555, fill: teal, opacity: 0.96
    }, '青绿三角');
    triangle.matrix = multiply(translation(570, 555), rotation(10));

    const sun = exampleNode('ellipse', {
      width: 305, height: 305, x: 760, y: 335, fill: coral
    }, '珊瑚日轮');
    const ring = exampleNode('ellipse', {
      width: 438, height: 438, x: 760, y: 335, fill: 'none', stroke: dark, strokeWidth: 2.4
    }, '日轮外环');
    const sunGroup = makeExampleGroup([sun, ring], '日轮');

    const star = exampleNode('star', {
      width: 148, height: 148, x: 910, y: 610, fill: amber, points: 5, innerRatio: 0.46
    }, '琥珀星');
    star.matrix = multiply(translation(910, 610), rotation(-8));

    const square = exampleNode('rect', {
      width: 76, height: 76, x: 932, y: 190, radius: 19, fill: cream
    }, '奶油方块');
    square.matrix = multiply(translation(932, 190), rotation(17));

    const dot = exampleNode('ellipse', {
      width: 92, height: 92, x: 252, y: 650, fill: coral, opacity: 0.94
    }, '圆点');

    return createDocument({
      name: '暮色构成 · 示例',
      width: 1200,
      height: 800,
      background,
      nodes: [backRect, triangle, sunGroup, star, square, dot]
    });
  }

  function loadExample() {
    flushPendingNudge();
    if (mode === '3d') {
      load3DExample();
      return;
    }
    const hadContent = doc.nodes.length > 0;
    const preserve3D = deepClone(doc.scene3d);
    const example = buildExampleDocument();
    example.scene3d = preserve3D;
    runChange(() => {
      doc = example;
      selection = [];
      selection3d = [];
      activeTool = 'select';
    });
    window.setTimeout(() => fitView(), 30);
    toast(hadContent ? '已载入示例构图，按 Ctrl+Z 可撤销' : '已载入示例构图，试着拖动图形吧', 'success', 3000);
    closeModal();
  }

  function loadExampleForMode() {
    if (mode === '3d') load3DExample();
    else loadExample();
  }

  function load3DExample() {
    flushPendingNudge();
    const hadContent = doc.scene3d.nodes.length > 0;
    const changed = runChange(() => {
      doc.scene3d = buildExample3DScene();
      if (doc.name === '未命名作品') doc.name = '三维构成 · 示例';
      selection3d = [];
      transformMode3D = 'translate';
      activeTool = 'select';
    });
    if (mcMode && changed && normalizeAllBlockSizes() > 0) {
      renderAll();
      scheduleSave();
    }
    window.setTimeout(() => {
      if (mode === '3d') {
        rebuild3DScene();
        fit3DView();
      }
    }, 40);
    toast(
      mcMode
        ? '已载入 3D 示例，并按方块比例完成归一化'
        : (hadContent ? '已载入 3D 示例场景，可撤销' : '已载入 3D 示例场景，拖拽控制轴试试'),
      'success',
      3000
    );
    closeModal();
  }

  function newDocument() {
    flushPendingNudge();
    if (drag) return;
    closeMenus();
    const hadContent = doc.nodes.length > 0 || doc.scene3d.nodes.length > 0;
    runChange(() => {
      doc = createDocument();
      selection = [];
      selection3d = [];
      activeTool = 'select';
    });
    window.setTimeout(() => {
      if (mode === '3d') reset3DView();
      else fitView();
    }, 20);
    toast(hadContent ? '已新建空白作品，按 Ctrl+Z 可恢复' : '已经是空白作品了，开始创作吧', 'success', 2600);
  }

  /* ------------------------------------------------------------------ *
   * 3D mode: scene engine, selection, inspector and commands
   * ------------------------------------------------------------------ */

  function readModePreference() {
    try {
      return window.localStorage.getItem(MODE_KEY) === '3d' ? '3d' : '2d';
    } catch (error) {
      return '2d';
    }
  }

  function saveModePreference() {
    try {
      window.localStorage.setItem(MODE_KEY, mode);
    } catch (error) {
      // A restricted storage context should not prevent mode switching.
    }
  }

  function updateModeChrome() {
    if (!doc) return;
    const is3D = mode === '3d';
    els.appShell.dataset.mode = mode;
    document.body.dataset.mode = mode;
    els.canvasShell.classList.toggle('is-3d', is3D);
    els.tools2d.hidden = is3D;
    els.tools3d.hidden = !is3D;
    els.threeViewport.hidden = !is3D;
    els.modeButtons.forEach((button) => {
      button.classList.toggle('is-active', button.dataset.mode === mode);
    });
    els.export2dGroup.hidden = is3D;
    els.export3dGroup.hidden = !is3D;
    els.layersFoot.textContent = is3D
      ? (mcMode ? 'MC 模式：左键破坏 · 右键连续放置' : '选择对象以编辑材质与变换')
      : '拖动图层可调整前后顺序';
    els.threeEmpty.classList.toggle('is-hidden', doc.scene3d.nodes.length > 0 || mcMode);
    update3DTransformUI();
    updateMCModeUI();
    if (is3D) update3DStatus();
  }

  function update3DTransformUI() {
    for (const button of els.threeTransformButtons) {
      button.classList.toggle('is-active', button.dataset.transformMode === transformMode3D);
    }
    if (els.threeSnapBtn) {
      els.threeSnapBtn.classList.toggle('is-on', snap3D);
      els.threeSnapBtn.setAttribute('aria-pressed', String(snap3D));
    }
  }

  function setMode(nextMode, options = {}) {
    if (nextMode !== '2d' && nextMode !== '3d') return;
    if (nextMode === mode && !options.force) {
      updateModeChrome();
      return;
    }
    if (threeTransform && threeTransform.dragging) return;
    if (drag) cancelActiveGesture();
    if (borderCrop) cancelBorderCrop();
    flushPendingNudge();
    closeMenus();
    hideCustomPopover();
    mode = nextMode;
    if (mode !== '3d' && boxSelect3D) set3DBoxSelectMode(false);
    if (mode !== '3d' && mcMode) {
      mcMode = false;
      mcBlockType = null;
      mcBatchMode = false;
      mcBatchReplace = false;
      clearMCBatchStart();
      applyMCModeCameraControls();
    }
    if (activeTool !== 'select') {
      activeTool = 'select';
      updateToolUI();
    }
    updateModeChrome();
    if (mode === '3d') {
      if (!initThree3D()) {
        mode = '2d';
        updateModeChrome();
        renderAll();
        return;
      }
      resizeThree();
      startThreeLoop();
      renderAll();
      if (options.fit || threeFirstEntry) {
        if (doc.scene3d.nodes.length) fit3DView();
        else reset3DView();
      }
      threeFirstEntry = false;
    } else {
      stopThreeLoop();
      renderAll();
    }
    saveModePreference();
  }

  function threeAvailable() {
    return Boolean(window.THREE
      && THREE.WebGLRenderer
      && THREE.OrbitControls
      && THREE.TransformControls);
  }

  function showThreeFailure(message) {
    threeFailed = true;
    const modeButton = els.modeButtons.find((button) => button.dataset.mode === '3d');
    if (modeButton) {
      modeButton.disabled = true;
      modeButton.title = message || '当前环境无法启用 3D';
    }
    toast(message || '当前环境无法启用 3D 模式', 'error', 3600);
  }

  function createEnvironmentTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(0.32, '#f6f1e8');
    gradient.addColorStop(0.55, '#e2e6ee');
    gradient.addColorStop(0.7, '#b9c0cd');
    gradient.addColorStop(1, '#8e96a6');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 512, 256);
    const sun = context.createRadialGradient(120, 65, 0, 120, 65, 115);
    sun.addColorStop(0, 'rgba(255,255,255,1)');
    sun.addColorStop(0.3, 'rgba(255,244,224,0.8)');
    sun.addColorStop(1, 'rgba(255,244,224,0)');
    context.fillStyle = sun;
    context.fillRect(0, 0, 512, 256);
    const texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.encoding = THREE.sRGBEncoding;
    texture.needsUpdate = true;
    return texture;
  }

  function initThree3D() {
    if (threeInitialized) return true;
    if (threeFailed) return false;
    if (!threeAvailable()) {
      showThreeFailure('3D 引擎未加载，请检查 vendor 目录');
      return false;
    }
    try {
      const host = els.threeCanvasHost;
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), false);
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.95;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.setAttribute('aria-label', '3D 场景画布');
      host.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = null;
      const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 220);
      camera.position.set(6.4, 5, 8.3);

      const orbit = new THREE.OrbitControls(camera, renderer.domElement);
      orbit.target.set(0, 0.9, 0);
      orbit.enableDamping = true;
      orbit.dampingFactor = 0.085;
      orbit.screenSpacePanning = true;
      orbit.minDistance = 2;
      orbit.maxDistance = 36;
      orbit.maxPolarAngle = Math.PI * 0.495;
      orbit.update();
      orbit.addEventListener('change', () => {
        if (mcMode) {
          mcHoverDirty = true;
          updateMCThumb();
        }
      });

      scene.add(new THREE.HemisphereLight(0xffffff, 0x8c93a2, 0.42));
      const keyLight = new THREE.DirectionalLight(0xfff3e5, 1.22);
      keyLight.position.set(6.5, 10, 7.5);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.left = -14;
      keyLight.shadow.camera.right = 14;
      keyLight.shadow.camera.top = 14;
      keyLight.shadow.camera.bottom = -14;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 36;
      keyLight.shadow.bias = -0.0003;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);
      const fillLight = new THREE.DirectionalLight(0xc9dcff, 0.28);
      fillLight.position.set(-7, 5, -5);
      scene.add(fillLight);

      try {
        const texture = createEnvironmentTexture();
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromEquirectangular(texture).texture;
        texture.dispose();
        pmrem.dispose();
      } catch (environmentError) {
        console.warn('3D environment setup skipped:', environmentError);
      }

      const gridGroup = new THREE.Group();
      const fineGrid = new THREE.GridHelper(30, 30, 0xbfc4d0, 0xd4d7df);
      fineGrid.position.y = 0.003;
      fineGrid.material.transparent = true;
      fineGrid.material.opacity = 0.6;
      fineGrid.material.depthWrite = false;
      gridGroup.add(fineGrid);
      const majorGrid = new THREE.GridHelper(30, 6, 0xa9afbc, 0xa9afbc);
      majorGrid.position.y = 0.004;
      majorGrid.material.transparent = true;
      majorGrid.material.opacity = 0.32;
      majorGrid.material.depthWrite = false;
      gridGroup.add(majorGrid);
      scene.add(gridGroup);

      const shadowMaterial = new THREE.ShadowMaterial({ color: 0x2b3042, opacity: 0.24 });
      const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), shadowMaterial);
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.y = 0;
      shadowPlane.receiveShadow = true;
      scene.add(shadowPlane);

      const root = new THREE.Group();
      root.name = 'ShapeCraft 3D artwork';
      scene.add(root);
      const helperGroup = new THREE.Group();
      helperGroup.name = 'Selection helpers';
      scene.add(helperGroup);

      const mcHighlight = createMCHighlight();
      scene.add(mcHighlight);

      const transform = new THREE.TransformControls(camera, renderer.domElement);
      transform.setSize(0.82);
      transform.space = 'world';
      transform.visible = false;
      scene.add(transform);
      transform.addEventListener('mouseDown', begin3DGesture);
      transform.addEventListener('mouseUp', end3DGesture);
      transform.addEventListener('objectChange', on3DObjectChange);

      threeRenderer = renderer;
      threeScene = scene;
      threeCamera = camera;
      threeOrbit = orbit;
      applyOrbitLimits();
      threeTransform = transform;
      threeRoot = root;
      threeHelperGroup = helperGroup;
      threeMcHighlight = mcHighlight;
      threeGridGroup = gridGroup;
      threeShadowPlane = shadowPlane;
      threeDirLight = keyLight;
      threeInitialized = true;

      renderer.domElement.addEventListener('pointerdown', onThreePointerDown);
      renderer.domElement.addEventListener('pointerup', onThreePointerUp);
      renderer.domElement.addEventListener('pointermove', onThreePointerMove);
      renderer.domElement.addEventListener('pointerleave', onThreePointerLeave);
      renderer.domElement.addEventListener('pointercancel', () => {
        threePointerDown = null;
        cancelThreeMarquee();
        mcPointer.inside = false;
        if (mcMode) mcHoverDirty = true;
      });
      renderer.domElement.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        toast('3D 渲染上下文已丢失，请刷新页面重试', 'error', 4000);
      });

      if (typeof ResizeObserver !== 'undefined') {
        threeResizeObserver = new ResizeObserver(() => resizeThree());
        threeResizeObserver.observe(host);
      }
      configureThreeSnap();
      resizeThree();
      return true;
    } catch (error) {
      console.warn('Unable to initialise 3D:', error);
      showThreeFailure('WebGL 初始化失败，当前环境无法运行 3D 模式');
      try {
        if (threeRenderer) {
          threeRenderer.dispose();
          threeRenderer.domElement.remove();
        }
      } catch (disposeError) {
        // Ignore secondary errors.
      }
      threeRenderer = null;
      threeInitialized = false;
      return false;
    }
  }

  function resizeThree() {
    if (!threeInitialized || !threeRenderer || !threeCamera) return;
    const host = els.threeCanvasHost;
    if (!host) return;
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    if (width < 2 || height < 2) return;
    threeRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    threeRenderer.setSize(width, height, false);
    threeCamera.aspect = width / height;
    threeCamera.updateProjectionMatrix();
    if (mcMode) mcHoverDirty = true;
  }

  function startThreeLoop() {
    if (!threeInitialized || threeLoopActive) return;
    threeLoopActive = true;
    const tick = () => {
      if (!threeLoopActive) return;
      threeRafId = window.requestAnimationFrame(tick);
      if (mode !== '3d' || !threeRenderer) return;
      if (threeOrbit && !(threeTransform && threeTransform.dragging)) threeOrbit.update();
      if (mcMode && mcHoverDirty) {
        mcHoverDirty = false;
        updateMCHighlight();
      }
      threeRenderer.render(threeScene, threeCamera);
    };
    tick();
  }

  function stopThreeLoop() {
    threeLoopActive = false;
    if (threeRafId) window.cancelAnimationFrame(threeRafId);
    threeRafId = null;
  }

  function disposeThreeObject(object) {
    if (!object) return;
    object.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) {
          if (material && material.dispose) material.dispose();
        }
      }
    });
  }

  function geometryFor3D(type) {
    switch (type) {
      case 'box':
        return new THREE.BoxGeometry(1.6, 1.6, 1.6);
      case 'sphere':
        return new THREE.SphereGeometry(1, 40, 28);
      case 'cylinder':
        return new THREE.CylinderGeometry(0.78, 0.78, 1.8, 36);
      case 'cone':
        return new THREE.ConeGeometry(1, 2, 36);
      case 'torus': {
        const geometry = new THREE.TorusGeometry(0.86, 0.32, 20, 56);
        geometry.rotateX(Math.PI / 2);
        return geometry;
      }
      default:
        return new THREE.BoxGeometry(1, 1, 1);
    }
  }

  function materialFor3D(node) {
    const color = new THREE.Color(toHex6(node.color, '#6467F2'));
    color.convertSRGBToLinear();
    const transparent = node.opacity < 0.995;
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: clamp(node.roughness, 0, 1),
      metalness: clamp(node.metalness, 0, 1),
      transparent,
      opacity: clamp(node.opacity, 0, 1),
      depthWrite: node.opacity > 0.45,
      envMapIntensity: 0.55
    });
    material.name = node.name;
    return material;
  }

  function build3DObject(node, parent, isTopLevel = false) {
    let object;
    if (node.type === 'group') {
      object = new THREE.Group();
    } else {
      object = new THREE.Mesh(geometryFor3D(node.type), materialFor3D(node));
      object.castShadow = true;
      object.receiveShadow = true;
    }
    object.name = node.name;
    object.position.set(node.position.x, node.position.y, node.position.z);
    object.rotation.set(
      (node.rotation.x * Math.PI) / 180,
      (node.rotation.y * Math.PI) / 180,
      (node.rotation.z * Math.PI) / 180
    );
    object.scale.set(node.scale.x, node.scale.y, node.scale.z);
    object.visible = node.visible !== false;
    if (isTopLevel) {
      object.userData.nodeId = node.id;
      threeObjectMap.set(node.id, object);
    }
    if (node.type === 'group') {
      for (const child of node.children || []) {
        build3DObject(child, object, false);
      }
    }
    parent.add(object);
    return object;
  }

  function updateThreeBackground() {
    if (!doc || !els.threeViewport) return;
    els.threeViewport.style.setProperty('--three-bg', doc.scene3d.background);
  }

  function rebuild3DScene() {
    if (!threeInitialized || !threeRoot) return;
    if (threeTransform) {
      threeTransform.detach();
      threeTransform.visible = false;
      threeTransform.enabled = true;
    }
    for (const child of [...threeRoot.children]) {
      threeRoot.remove(child);
      disposeThreeObject(child);
    }
    threeObjectMap.clear();
    for (const node of doc.scene3d.nodes) {
      build3DObject(node, threeRoot, true);
    }
    updateThreeBackground();
    if (threeGridGroup) threeGridGroup.visible = doc.scene3d.grid !== false;
    if (threeShadowPlane) threeShadowPlane.visible = doc.scene3d.shadows !== false;
    if (threeRenderer) {
      threeRenderer.shadowMap.enabled = doc.scene3d.shadows !== false;
      threeRenderer.shadowMap.needsUpdate = true;
    }
    if (threeDirLight) threeDirLight.castShadow = doc.scene3d.shadows !== false;
    refresh3DSelectionHelpers();
    threeRoot.updateMatrixWorld(true);
  }

  function createRainbowOutline(options = {}) {
    const group = new THREE.Group();
    group.name = 'Rainbow outline';
    group.frustumCulled = false;
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const thickness = finite(options.thickness, 0.014);
    const opacity = finite(options.opacity, 0.96);
    const depthTest = options.depthTest !== false;
    const renderOrder = finite(options.renderOrder, 20);
    const bars = [];
    for (let index = 0; index < 12; index += 1) {
      const color = new THREE.Color().setHSL(index / 12, 0.82, 0.56);
      const material = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthTest,
        depthWrite: false,
        toneMapped: false
      });
      const bar = new THREE.Mesh(geometry, material);
      bar.frustumCulled = false;
      bar.renderOrder = renderOrder;
      group.add(bar);
      bars.push(bar);
    }
    group.userData.bars = bars;
    group.userData.geometry = geometry;
    group.userData.thickness = thickness;
    return group;
  }

  function updateRainbowOutline(outline, min, max, pad = 0.006) {
    if (!outline) return;
    const bars = outline.userData.bars;
    if (!Array.isArray(bars) || bars.length !== 12) return;
    const thickness = finite(outline.userData.thickness, 0.014);
    const minX = min.x - pad;
    const minY = min.y - pad;
    const minZ = min.z - pad;
    const maxX = max.x + pad;
    const maxY = max.y + pad;
    const maxZ = max.z + pad;
    const sizeX = maxX - minX;
    const sizeY = maxY - minY;
    const sizeZ = maxZ - minZ;
    let index = 0;
    const placeBar = (x, y, z, sx, sy, sz) => {
      const bar = bars[index];
      index += 1;
      bar.position.set(x, y, z);
      bar.scale.set(sx, sy, sz);
    };
    for (const y of [minY, maxY]) {
      for (const z of [minZ, maxZ]) {
        placeBar((minX + maxX) / 2, y, z, sizeX + thickness, thickness, thickness);
      }
    }
    for (const x of [minX, maxX]) {
      for (const z of [minZ, maxZ]) {
        placeBar(x, (minY + maxY) / 2, z, thickness, sizeY + thickness, thickness);
      }
    }
    for (const x of [minX, maxX]) {
      for (const y of [minY, maxY]) {
        placeBar(x, y, (minZ + maxZ) / 2, thickness, thickness, sizeZ + thickness);
      }
    }
    outline.visible = true;
  }

  function updateRainbowOutlineFromObject(outline, object, pad = 0.008) {
    if (!outline || !object) return;
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) {
      outline.visible = false;
      return;
    }
    updateRainbowOutline(outline, box.min, box.max, pad);
  }

  function clear3DSelectionHelpers() {
    if (!threeHelperGroup) return;
    for (const child of [...threeHelperGroup.children]) {
      threeHelperGroup.remove(child);
      disposeThreeObject(child);
    }
    threeSelectionHelpers = [];
  }

  function refresh3DSelectionHelpers() {
    if (!threeInitialized) return;
    if (threeTransform) {
      threeTransform.detach();
      threeTransform.visible = false;
    }
    clear3DSelectionHelpers();
    if (mcMode) {
      update3DStatus();
      return;
    }
    const nodes = selected3DNodes().filter((node) => node.visible !== false);
    for (const node of nodes) {
      const object = threeObjectMap.get(node.id);
      if (!object) continue;
      const helper = createRainbowOutline({
        thickness: 0.016,
        opacity: 0.96,
        depthTest: false,
        renderOrder: 20
      });
      updateRainbowOutlineFromObject(helper, object, 0.01);
      threeHelperGroup.add(helper);
      threeSelectionHelpers.push({ helper, nodeId: node.id });
    }
    if (!boxSelect3D && nodes.length === 1 && !nodes[0].locked && threeObjectMap.has(nodes[0].id) && threeTransform) {
      threeTransform.attach(threeObjectMap.get(nodes[0].id));
      threeTransform.setMode(transformMode3D);
      threeTransform.visible = true;
      configureThreeSnap();
    }
    update3DStatus();
  }

  function update3DSelectionHelperGeometry() {
    for (const item of threeSelectionHelpers) {
      const object = threeObjectMap.get(item.nodeId);
      if (!object) continue;
      updateRainbowOutlineFromObject(item.helper, object, 0.01);
    }
  }

  function update3DStatus() {
    if (!els.threeStatus || mode !== '3d') return;
    if (mcMode) {
      const template = getMCTemplate();
      const placementHint = template && !templateFitsSingleBlock(template)
        ? (mcPlacementMode === 'rotate' ? '绕顶点旋转' : '顶点吸附')
        : '可吸附 / 旋转';
      els.threeStatus.textContent = template
        ? `MC · 自定义物块 ${template.name} · ${templateMCScaleLabel(template)} · ${placementHint}`
        : (mcBlockType
          ? `MC · ${PRIMITIVES_3D[mcBlockType].label} · 左键破坏 / 右键放置`
          : 'MC 模式 · 在左侧方块栏选择模型或自定义物块');
      return;
    }
    const nodes = selected3DNodes();
    if (!nodes.length) {
      els.threeStatus.textContent = '未选择对象 · 点击体块开始编辑';
      return;
    }
    if (nodes.length === 1) {
      const node = nodes[0];
      const typeLabel = node.type === 'group'
        ? `组合 · ${(node.children || []).length} 个体块`
        : (PRIMITIVES_3D[node.type] ? PRIMITIVES_3D[node.type].label : '3D 对象');
      els.threeStatus.textContent = `${node.name} · ${typeLabel}${node.locked ? ' · 已锁定' : ''}`;
      return;
    }
    els.threeStatus.textContent = `已选择 ${nodes.length} 个对象`;
  }

  function refresh3DSelectionUI() {
    if (mode !== '3d') return;
    renderInspector();
    renderLayers();
    refresh3DSelectionHelpers();
    update3DStatus();
    lastSelectionSignature = selection3d.join('|');
  }

  function setSelection3D(ids, additive = false) {
    const next = additive ? [...new Set([...selection3d, ...ids])] : [...new Set(ids)];
    selection3d = sanitize3DSelection(next);
    if (!additive || !threeSelectionAnchorId || !selection3d.includes(threeSelectionAnchorId)) {
      threeSelectionAnchorId = selection3d[0] || null;
    }
    refresh3DSelectionUI();
  }

  function toggleSelection3D(id) {
    const wasSelected = selection3d.includes(id);
    if (wasSelected) selection3d = selection3d.filter((entry) => entry !== id);
    else selection3d = [...selection3d, id];
    selection3d = sanitize3DSelection(selection3d);
    if (!wasSelected) threeSelectionAnchorId = id;
    else if (threeSelectionAnchorId === id) threeSelectionAnchorId = selection3d[0] || null;
    refresh3DSelectionUI();
  }

  function select3DRange(fromId, toId) {
    if (!threeInitialized || !threeRoot) return false;
    const fromObject = threeObjectMap.get(fromId);
    const toObject = threeObjectMap.get(toId);
    if (!fromObject || !toObject) return false;
    threeRoot.updateMatrixWorld(true);
    const centerOf = (object) => {
      const box = new THREE.Box3().setFromObject(object);
      if (!box.isEmpty()) return box.getCenter(new THREE.Vector3());
      const node = findTop3DNode(object.userData.nodeId);
      return new THREE.Vector3(node ? node.position.x : 0, node ? node.position.y : 0, node ? node.position.z : 0);
    };
    const fromCenter = centerOf(fromObject);
    const toCenter = centerOf(toObject);
    const min = new THREE.Vector3(
      Math.min(fromCenter.x, toCenter.x),
      Math.min(fromCenter.y, toCenter.y),
      Math.min(fromCenter.z, toCenter.z)
    );
    const max = new THREE.Vector3(
      Math.max(fromCenter.x, toCenter.x),
      Math.max(fromCenter.y, toCenter.y),
      Math.max(fromCenter.z, toCenter.z)
    );
    const epsilon = 0.0001;
    const ids = [];
    for (const node of doc.scene3d.nodes) {
      if (node.visible === false || node.locked) continue;
      const object = threeObjectMap.get(node.id);
      if (!object) continue;
      const center = centerOf(object);
      if (center.x < min.x - epsilon || center.x > max.x + epsilon) continue;
      if (center.y < min.y - epsilon || center.y > max.y + epsilon) continue;
      if (center.z < min.z - epsilon || center.z > max.z + epsilon) continue;
      ids.push(node.id);
    }
    if (!ids.length) return false;
    selection3d = sanitize3DSelection(ids);
    refresh3DSelectionUI();
    return true;
  }

  function pick3D(clientX, clientY) {
    if (!threeInitialized || !threeCamera || !threeRoot) return null;
    const rect = threeRenderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, threeCamera);
    const intersections = raycaster.intersectObjects(threeRoot.children, true);
    for (const intersection of intersections) {
      let object = intersection.object;
      while (object && !object.userData.nodeId) object = object.parent;
      if (object && object.userData.nodeId) return object.userData.nodeId;
    }
    return null;
  }

  function mcBlockMetrics(type) {
    const primitive = PRIMITIVES_3D[type];
    const dims = primitive.blockDims;
    const scale = MC_BLOCK_FIT / Math.max(dims[0], dims[1], dims[2]);
    const scaledDims = dims.map((dimension) => dimension * scale);
    return { scale, dims: scaledDims, height: scaledDims[1] };
  }

  function mcFaceFromNormal(normal) {
    const ax = Math.abs(normal.x);
    const ay = Math.abs(normal.y);
    const az = Math.abs(normal.z);
    if (ax >= ay && ax >= az) return { axis: 'x', sign: normal.x >= 0 ? 1 : -1 };
    if (ay >= az) return { axis: 'y', sign: normal.y >= 0 ? 1 : -1 };
    return { axis: 'z', sign: normal.z >= 0 ? 1 : -1 };
  }

  function mcTargetFromObjectHit(hit) {
    const face = mcFaceFromNormal(hit.normal);
    const inside = hit.point.clone().addScaledVector(hit.normal, -0.03);
    const cell = {
      x: Math.floor(inside.x),
      y: Math.floor(inside.y),
      z: Math.floor(inside.z)
    };
    cell[face.axis] += face.sign;
    return { cell, face };
  }

  function mcSnapRotationForFace(face) {
    if (face.axis === 'x') {
      return face.sign > 0
        ? { x: 0, y: 0, z: 270 }
        : { x: 0, y: 0, z: 90 };
    }
    if (face.axis === 'z') {
      return face.sign > 0
        ? { x: 90, y: 0, z: 0 }
        : { x: 270, y: 0, z: 0 };
    }
    return face.sign > 0
      ? { x: 0, y: 0, z: 0 }
      : { x: 180, y: 0, z: 0 };
  }

  function mcTargetForHit(hit) {
    if (hit.kind === 'ground') {
      return {
        cell: { x: Math.floor(hit.point.x), y: 0, z: Math.floor(hit.point.z) },
        face: { axis: 'y', sign: 1 }
      };
    }
    return mcTargetFromObjectHit(hit);
  }

  function mcComputePlacement(type, target, rotation, snap) {
    const cell = target.cell;
    const metrics = mcBlockMetrics(type);
    const extents = mcOrientedExtents(metrics, rotation);
    const position = {
      x: cell.x + 0.5,
      y: cell.y + 0.5,
      z: cell.z + 0.5
    };
    if (snap) {
      const plane = target.face.sign > 0
        ? cell[target.face.axis]
        : cell[target.face.axis] + 1;
      position[target.face.axis] =
        plane + (target.face.sign * extents[target.face.axis]) / 2;
    } else {
      position.y = cell.y + extents.y / 2;
    }
    return { position, rotation, metrics, extents, cell };
  }

  function ensureMCThumbRenderer() {
    if (mcThumbRenderer) return true;
    if (mcThumbFailed || !els.mcPreviewCanvas) return false;
    try {
      const renderer = new THREE.WebGLRenderer({
        canvas: els.mcPreviewCanvas,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power'
      });
      renderer.setPixelRatio(1);
      renderer.setSize(80, 80, false);
      renderer.setClearColor(0x000000, 0);
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.toneMapping = THREE.NoToneMapping;

      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffffff, 0x465064, 0.48));
      const keyLight = new THREE.DirectionalLight(0xfff3e5, 0.82);
      keyLight.position.set(3, 5, 4);
      scene.add(keyLight);
      const fillLight = new THREE.DirectionalLight(0xbcd0ff, 0.16);
      fillLight.position.set(-4, 2, -3);
      scene.add(fillLight);

      const camera = new THREE.OrthographicCamera(-1.05, 1.05, 1.05, -1.05, 0.01, 20);
      camera.position.set(2.3, 1.9, 2.7);
      camera.lookAt(0, 0, 0);
      camera.userData.thumbSpan = 1.05;

      mcThumbRenderer = renderer;
      mcThumbScene = scene;
      mcThumbCamera = camera;
      return true;
    } catch (error) {
      console.warn('Unable to create MC thumbnail preview:', error);
      mcThumbFailed = true;
      return false;
    }
  }

  function setMCThumbCameraSpan(span) {
    if (!mcThumbCamera) return;
    const value = Math.max(0.65, span);
    if (mcThumbCamera.userData.thumbSpan === value) return;
    mcThumbCamera.userData.thumbSpan = value;
    mcThumbCamera.left = -value;
    mcThumbCamera.right = value;
    mcThumbCamera.top = value;
    mcThumbCamera.bottom = -value;
    mcThumbCamera.updateProjectionMatrix();
  }

  function clearMCThumbMesh() {
    if (!mcThumbMesh) return;
    if (mcThumbScene) mcThumbScene.remove(mcThumbMesh);
    disposeThreeObject(mcThumbMesh);
    mcThumbMesh = null;
    mcThumbType = null;
    mcThumbTemplateKey = null;
  }

  function setMCThumbType(type) {
    if (!mcThumbRenderer || !mcThumbScene) return false;
    if (mcThumbMesh && mcThumbType === type && !mcThumbTemplateKey) return true;
    clearMCThumbMesh();
    const color = new THREE.Color(toHex6(PRIMITIVES_3D[type].blockColor, '#6467F2'));
    color.convertSRGBToLinear();
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.58,
      metalness: 0.02,
      emissive: color.clone().multiplyScalar(0.025)
    });
    const mesh = new THREE.Mesh(geometryFor3D(type), material);
    const metrics = mcBlockMetrics(type);
    mesh.scale.setScalar(metrics.scale);
    mesh.frustumCulled = false;
    mcThumbScene.add(mesh);
    mcThumbMesh = mesh;
    mcThumbType = type;
    setMCThumbCameraSpan(1.05);
    return true;
  }

  function setMCThumbTemplate(template) {
    if (!mcThumbRenderer || !mcThumbScene || !template || !template.payload || !template.payload.node) return false;
    const size = template3DSize(template);
    const fitToBlock = templateFitsSingleBlock(template);
    const factor = fitToBlock && size && size.max > 1.0001 ? 1 / size.max : 1;
    const key = `${template.id}|${template.updatedAt}|${factor.toFixed(6)}|${fitToBlock ? 'single' : 'original'}`;
    if (mcThumbMesh && mcThumbTemplateKey === key && !mcThumbType) return true;
    clearMCThumbMesh();
    const clone = deepClone(template.payload.node);
    clearTemplateFlags3D(clone);
    if (factor !== 1) {
      clone.scale.x = round(clone.scale.x * factor, 6);
      clone.scale.y = round(clone.scale.y * factor, 6);
      clone.scale.z = round(clone.scale.z * factor, 6);
    }
    const container = new THREE.Group();
    const object = build3DObject(clone, container, false);
    container.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) {
      container.remove(object);
      disposeThreeObject(object);
      return false;
    }
    if (fitToBlock) {
      const center = box.getCenter(new THREE.Vector3());
      object.position.x -= center.x;
      object.position.y -= center.y;
      object.position.z -= center.z;
      setMCThumbCameraSpan(1.05);
    } else {
      // Original-size groups are shown around the center of their minimum-
      // coordinate vertex block, matching the placement pivot.
      const anchor = new THREE.Vector3(
        box.min.x + 0.5,
        box.min.y + 0.5,
        box.min.z + 0.5
      );
      object.position.x -= anchor.x;
      object.position.y -= anchor.y;
      object.position.z -= anchor.z;
      let radius = 0;
      for (const x of [box.min.x, box.max.x]) {
        for (const y of [box.min.y, box.max.y]) {
          for (const z of [box.min.z, box.max.z]) {
            radius = Math.max(radius, anchor.distanceTo(new THREE.Vector3(x, y, z)));
          }
        }
      }
      setMCThumbCameraSpan(Math.max(1.05, radius * 1.15));
    }
    container.frustumCulled = false;
    mcThumbScene.add(container);
    mcThumbMesh = container;
    mcThumbType = null;
    mcThumbTemplateKey = key;
    return true;
  }

  function updateMCThumb() {
    const template = getMCTemplate();
    const liveTemplate = !!template && mcPlacementMode === 'rotate';
    const livePrimitive = !template && !!mcBlockType && mcPlacementMode === 'rotate';
    const active = mode === '3d' && mcMode && (liveTemplate || livePrimitive);
    if (!active || mcThumbFailed || !ensureMCThumbRenderer()
      || (liveTemplate ? !setMCThumbTemplate(template) : !setMCThumbType(mcBlockType))) {
      if (els.mcPreviewSlot) els.mcPreviewSlot.classList.remove('is-preview');
      if (els.mcAnchorDot) els.mcAnchorDot.hidden = true;
      return;
    }
    const originalTemplate = liveTemplate && template && !templateFitsSingleBlock(template);
    if (els.mcAnchorDot) els.mcAnchorDot.hidden = !originalTemplate;
    const rotation = mcManualRotation;
    mcThumbMesh.rotation.set(
      (rotation.x * Math.PI) / 180,
      (rotation.y * Math.PI) / 180,
      (rotation.z * Math.PI) / 180
    );
    if (threeCamera && threeOrbit) {
      const span = mcThumbCamera.userData.thumbSpan || 1.05;
      const distance = Math.max(4, span * 3.4);
      const viewDirection = new THREE.Vector3().subVectors(threeCamera.position, threeOrbit.target);
      if (viewDirection.lengthSq() < 1e-6) viewDirection.set(2.3, 1.9, 2.7);
      viewDirection.normalize().multiplyScalar(distance);
      mcThumbCamera.position.copy(viewDirection);
      mcThumbCamera.up.set(0, 1, 0);
      mcThumbCamera.lookAt(0, 0, 0);
      mcThumbCamera.near = 0.01;
      mcThumbCamera.far = Math.max(80, distance + span * 4);
      mcThumbCamera.updateProjectionMatrix();
    }
    mcThumbRenderer.render(mcThumbScene, mcThumbCamera);
    if (els.mcPreviewSlot) els.mcPreviewSlot.classList.add('is-preview');
  }

  function mcOrientedExtents(metrics, rotation) {
    const half = new THREE.Vector3(
      metrics.dims[0] / 2,
      metrics.dims[1] / 2,
      metrics.dims[2] / 2
    );
    const box = new THREE.Box3(
      new THREE.Vector3(-half.x, -half.y, -half.z),
      new THREE.Vector3(half.x, half.y, half.z)
    );
    const euler = new THREE.Euler(
      (rotation.x * Math.PI) / 180,
      (rotation.y * Math.PI) / 180,
      (rotation.z * Math.PI) / 180,
      'XYZ'
    );
    box.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(euler));
    const size = box.getSize(new THREE.Vector3());
    return { x: size.x, y: size.y, z: size.z };
  }

  function createMCHighlight() {
    const group = createRainbowOutline({
      thickness: 0.012,
      opacity: 0.98,
      depthTest: false,
      renderOrder: 30
    });
    group.name = 'MC rainbow highlight';
    group.visible = false;
    return group;
  }

  function setMCHighlightBox(min, max, pad = 0.006) {
    if (!threeMcHighlight) return;
    updateRainbowOutline(threeMcHighlight, min, max, pad);
  }

  function hideMCHighlight() {
    if (threeMcHighlight && threeMcHighlight.visible) {
      threeMcHighlight.visible = false;
    }
  }

  function updateMCHighlight() {
    if (!threeMcHighlight) return;
    if (!mcMode || mode !== '3d' || !mcPointer.inside) {
      hideMCHighlight();
      return;
    }
    const hit = raycastMC(mcPointer.x, mcPointer.y);
    if (!hit || hit.kind !== 'object') {
      hideMCHighlight();
      return;
    }
    threeMcHighlight.position.set(0, 0, 0);
    threeMcHighlight.scale.set(1, 1, 1);
    if (hit.node.type === 'group' && !hit.node.mcCellOutline) {
      // A combined block is outlined as one overall volume rather than a
      // single cell, so it reads as a single merged object in MC.
      const object = threeObjectMap.get(hit.node.id) || hit.object;
      if (object) {
        object.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(object);
        if (!box.isEmpty()) {
          setMCHighlightBox(box.min, box.max, 0.008);
          threeMcHighlight.userData.cell = null;
          threeMcHighlight.userData.bounds = { min: box.min.clone(), max: box.max.clone() };
          threeMcHighlight.visible = true;
          return;
        }
      }
      hideMCHighlight();
      return;
    }
    // Draw a full unit-cell frame even when the pointed model is a sphere,
    // cone, cylinder or torus, mirroring Minecraft's block selection box.
    const inside = hit.point.clone().addScaledVector(hit.normal, -0.03);
    const cell = {
      x: Math.floor(inside.x),
      y: Math.floor(inside.y),
      z: Math.floor(inside.z)
    };
    setMCHighlightBox(
      new THREE.Vector3(cell.x, cell.y, cell.z),
      new THREE.Vector3(cell.x + 1, cell.y + 1, cell.z + 1),
      0.005
    );
    threeMcHighlight.userData.cell = cell;
    threeMcHighlight.userData.bounds = null;
    threeMcHighlight.visible = true;
  }

  function applyMCModeCameraControls() {
    if (!threeOrbit || typeof THREE === 'undefined') return;
    threeOrbit.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    threeOrbit.mouseButtons.MIDDLE = mcMode ? THREE.MOUSE.PAN : THREE.MOUSE.DOLLY;
    threeOrbit.mouseButtons.RIGHT = mcMode ? null : THREE.MOUSE.PAN;
  }

  function updateMCModeUI() {
    const active = mode === '3d' && mcMode;
    if (els.canvasShell) els.canvasShell.classList.toggle('is-mc', active);
    if (els.threeViewport) els.threeViewport.classList.toggle('is-mc', active);
    if (els.mcModeBtn) {
      els.mcModeBtn.classList.toggle('is-on', active);
      els.mcModeBtn.setAttribute('aria-pressed', String(active));
      els.mcModeBtn.title = active ? '退出 Minecraft 风格编辑' : '进入 Minecraft 风格编辑模式';
      const label = els.mcModeBtn.querySelector('span');
      if (label) label.textContent = active ? '退出 MC' : 'MC 编辑';
    }
    if (els.mcPanel) els.mcPanel.hidden = !active;
    if (els.tools3dLabel) els.tools3dLabel.textContent = active ? '方块栏' : '3D 对象';
    const selectedTemplate = active ? getMCTemplate() : null;
    const customSelected = !!selectedTemplate;
    const hasMCSelection = !!mcBlockType || customSelected;
    if (els.mcTypeLabel) {
      els.mcTypeLabel.textContent = selectedTemplate
        ? selectedTemplate.name
        : (mcBlockType ? PRIMITIVES_3D[mcBlockType].label : '未选择方块');
    }
    if (els.mcColorDot) {
      els.mcColorDot.style.background = mcBlockType ? PRIMITIVES_3D[mcBlockType].blockColor : '#d6dae3';
    }
    if (els.mcClearBtn) els.mcClearBtn.disabled = !hasMCSelection;
    const rotateMode = mcPlacementMode === 'rotate';
    const rotationControlsVisible = active && rotateMode;
    if (els.mcPlacementSwitch) {
      els.mcPlacementSwitch.dataset.mode = mcPlacementMode;
      els.mcPlacementSwitch.hidden = false;
    }
    for (const button of els.mcModeOptions) {
      const selected = button.dataset.mcMode === mcPlacementMode;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-checked', String(selected));
      button.disabled = false;
      button.title = '';
    }
    if (els.mcOrientation) els.mcOrientation.hidden = !rotationControlsVisible;
    if (els.mcCustomTools) els.mcCustomTools.hidden = !customSelected;
    if (els.mcCustomScale) {
      els.mcCustomScale.textContent = selectedTemplate ? templateMCScaleLabel(selectedTemplate) : '';
    }
    if (els.mcCustomThumb) {
      if (selectedTemplate) {
        const thumb = templateThumb(selectedTemplate);
        if (thumb) {
          els.mcCustomThumb.src = thumb;
          els.mcCustomThumb.alt = selectedTemplate.name;
        } else {
          els.mcCustomThumb.removeAttribute('src');
          els.mcCustomThumb.alt = '';
        }
      } else {
        els.mcCustomThumb.removeAttribute('src');
        els.mcCustomThumb.alt = '';
      }
    }
    if (els.mcPreviewSlot) {
      els.mcPreviewSlot.classList.toggle('is-custom', customSelected);
    }
    if (els.customBtn3d) {
      els.customBtn3d.classList.toggle('is-mc-active', active && customSelected);
    }
    for (const button of els.mcRotateButtons) {
      const axis = button.dataset.mcRotate;
      const degrees = mcManualRotation[axis] || 0;
      button.textContent = `${axis.toUpperCase()}${degrees}`;
      button.classList.toggle('is-turned', degrees !== 0);
      button.disabled = !rotationControlsVisible;
      button.title = `绕 ${axis.toUpperCase()} 轴旋转 90°（当前 ${degrees}°）`;
    }
    if (els.mcRotateReset) {
      els.mcRotateReset.disabled = !rotationControlsVisible
        || (!mcManualRotation.x && !mcManualRotation.y && !mcManualRotation.z);
    }
    if (els.mcBatchToggle) {
      els.mcBatchToggle.classList.toggle('is-on', mcBatchMode);
      els.mcBatchToggle.setAttribute('aria-checked', String(mcBatchMode));
    }
    if (els.mcBatchReplaceToggle) {
      els.mcBatchReplaceToggle.classList.toggle('is-on', mcBatchReplace);
      els.mcBatchReplaceToggle.setAttribute('aria-checked', String(mcBatchReplace));
      els.mcBatchReplaceToggle.disabled = !active || !mcBatchMode;
    }
    for (const button of els.add3dButtons) {
      button.classList.toggle('is-mc-active', active && !customSelected && button.dataset.add3d === mcBlockType);
    }
    for (const button of els.threeTransformButtons) {
      button.disabled = active;
    }
    if (els.threeSnapBtn) els.threeSnapBtn.disabled = active;
    if (els.threeEmpty && doc) {
      els.threeEmpty.classList.toggle('is-hidden', doc.scene3d.nodes.length > 0 || active);
    }
    if (els.threeHint) {
      els.threeHint.innerHTML = active
        ? '<kbd>左键</kbd> 破坏 <i></i><kbd>右键</kbd> 放置 <i></i><kbd>中键</kbd> 平移'
        : '<kbd>左键</kbd> 旋转 <i></i><kbd>右键</kbd> 平移 <i></i><kbd>滚轮</kbd> 缩放';
    }
    if (active) hideCustomPopover();
    if (!active) hideMCHighlight();
    else mcHoverDirty = true;
    updateMCThumb();
    if (mode === '3d') update3DStatus();
  }

  function normalizeAllBlockSizes() {
    if (!threeInitialized || !threeObjectMap || !doc) return 0;
    let count = 0;
    for (const node of doc.scene3d.nodes) {
      // Combined graphics keep their authored size when entering MC; only
      // individual primitives are normalized into one-block cells.
      if (node.type === 'group') continue;
      const object = threeObjectMap.get(node.id);
      if (!object) continue;
      object.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(object);
      if (box.isEmpty()) continue;
      const primitive = PRIMITIVES_3D[node.type];
      let maxDimension;
      if (primitive) {
        // Use the intrinsic model size for primitives: a rotated 1×1×1
        // cube is still a one-block object even though its world AABB grows.
        const dims = primitive.blockDims;
        maxDimension = Math.max(
          dims[0] * Math.abs(node.scale.x),
          dims[1] * Math.abs(node.scale.y),
          dims[2] * Math.abs(node.scale.z)
        );
      } else {
        const size = box.getSize(new THREE.Vector3());
        maxDimension = Math.max(size.x, size.y, size.z);
      }
      if (!Number.isFinite(maxDimension) || maxDimension <= MC_BLOCK_FIT + 1e-4) continue;
      const factor = MC_BLOCK_FIT / maxDimension;
      const oldMinY = box.min.y;
      node.scale.x = round(node.scale.x * factor, 5);
      node.scale.y = round(node.scale.y * factor, 5);
      node.scale.z = round(node.scale.z * factor, 5);
      // Scaling happens around the node origin, so lower it to keep the
      // object's bottom edge (and its relationship with the floor) intact.
      const newMinY = node.position.y + (oldMinY - node.position.y) * factor;
      node.position.y = round(node.position.y + oldMinY - newMinY, 5);
      count += 1;
    }
    return count;
  }

  function setMCMode(next) {
    next = Boolean(next);
    if (next === mcMode) return;
    if (next && (mode !== '3d' || !threeInitialized)) {
      toast('请先进入 3D 模式', 'default', 2200);
      return;
    }
    if (threeTransform && threeTransform.dragging) return;
    if (next && boxSelect3D) set3DBoxSelectMode(false);
    flushPendingNudge();
    closeMenus();
    const before = captureDocument();
    const previousSelection = [...selection];
    const previousSelection3D = [...selection3d];
    mcMode = next;
    mcBlockType = null;
    mcTemplateId = null;
    mcBatchMode = false;
    mcBatchReplace = false;
    clearMCBatchStart();
    selection3d = [];
    threeSelectionAnchorId = null;
    if (next) {
      mcPlacementMode = 'snap';
      mcManualRotation = { x: 0, y: 0, z: 0 };
    }
    const normalized = next && appSettings.mcAutoNormalize ? normalizeAllBlockSizes() : 0;
    applyMCModeCameraControls();
    if (normalized > 0) {
      pushPast(before, previousSelection, previousSelection3D);
      scheduleSave();
    }
    renderAll();
    updateMCModeUI();
    renderCustomRail();
    toast(
      next
        ? (normalized > 0
          ? `MC 编辑已开启：${normalized} 个模型已等比缩放到 1 方块以内`
          : 'MC 编辑已开启：选择方块后右键连续放置，左键破坏')
        : '已退出 MC 编辑模式',
      'success',
      2800
    );
  }

  function getMCTemplate() {
    return mcTemplateId ? templates.find((template) => template.id === mcTemplateId && template.mode === '3d') || null : null;
  }

  function setMCBlockType(type) {
    if (!mcMode) return;
    clearMCBatchStart();
    mcTemplateId = null;
    mcBlockType = type && PRIMITIVES_3D[type] ? type : null;
    if (selection3d.length) setSelection3D([]);
    updateMCModeUI();
    renderCustomRail();
  }

  function setMCTemplate(id) {
    if (!mcMode) return;
    const template = templates.find((item) => item.id === id && item.mode === '3d');
    if (!template) return;
    clearMCBatchStart();
    mcTemplateId = template.id;
    mcBlockType = null;
    if (selection3d.length) setSelection3D([]);
    updateMCModeUI();
    renderCustomRail();
    if (customPopoverMode === '3d') renderCustomPopover('3d');
    toast(`已选择自定义物块「${template.name}」· ${templateMCScaleLabel(template)}`, 'success', 2200);
  }

  function setMCPlacementMode(next) {
    if (next !== 'snap' && next !== 'rotate') return;
    clearMCBatchStart();
    mcPlacementMode = next;
    updateMCModeUI();
  }

  function rotateMCPending(axis) {
    if (!mcMode || mcPlacementMode !== 'rotate') return;
    if (!Object.prototype.hasOwnProperty.call(mcManualRotation, axis)) return;
    mcManualRotation[axis] = (mcManualRotation[axis] + 90) % 360;
    updateMCModeUI();
  }

  function resetMCRotation() {
    mcManualRotation = { x: 0, y: 0, z: 0 };
    updateMCModeUI();
  }

  function raycastMC(clientX, clientY) {
    if (!threeInitialized || !threeCamera || !threeRoot) return null;
    const rect = threeRenderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, threeCamera);
    threeRoot.updateMatrixWorld(true);
    const intersections = raycaster.intersectObjects(threeRoot.children, true);
    for (const intersection of intersections) {
      let object = intersection.object;
      while (object && !object.userData.nodeId) object = object.parent;
      if (!object || !object.userData.nodeId) continue;
      const node = findTop3DNode(object.userData.nodeId);
      if (!node || node.visible === false) continue;
      let normal = new THREE.Vector3(0, 1, 0);
      if (intersection.face) {
        const normalMatrix = new THREE.Matrix3().getNormalMatrix(intersection.object.matrixWorld);
        normal.copy(intersection.face.normal).applyMatrix3(normalMatrix).normalize();
      }
      return {
        kind: 'object',
        node,
        object,
        point: intersection.point.clone(),
        normal
      };
    }
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const point = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(plane, point)) {
      return { kind: 'ground', point };
    }
    return null;
  }

  function mcCellIsFree(cell) {
    const pad = 0.035;
    const target = new THREE.Box3(
      new THREE.Vector3(cell.x + pad, cell.y + pad, cell.z + pad),
      new THREE.Vector3(cell.x + 1 - pad, cell.y + 1 - pad, cell.z + 1 - pad)
    );
    threeRoot.updateMatrixWorld(true);
    for (const node of doc.scene3d.nodes) {
      if (node.visible === false) continue;
      const object = threeObjectMap.get(node.id);
      if (!object) continue;
      if (new THREE.Box3().setFromObject(object).intersectsBox(target)) return false;
    }
    return true;
  }

  function hideMCBatchGhost() {
    if (threeBatchGhost) threeBatchGhost.visible = false;
  }

  function clearMCBatchStart() {
    mcBatchStart = null;
    hideMCBatchGhost();
  }

  function ensureMCBatchGhost() {
    if (threeBatchGhost || !threeScene) return;
    const group = new THREE.Group();
    group.name = 'MC batch ghost';
    group.visible = false;
    const material = new THREE.MeshBasicMaterial({
      color: 0x5558e6,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    mesh.raycast = () => {};
    mesh.renderOrder = 4;
    group.add(mesh);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      new THREE.LineBasicMaterial({
        color: 0x1fb39a,
        transparent: true,
        opacity: 0.92,
        depthTest: false,
        depthWrite: false,
        toneMapped: false
      })
    );
    edges.raycast = () => {};
    edges.renderOrder = 5;
    group.add(edges);
    threeScene.add(group);
    threeBatchGhost = group;
  }

  function showMCBatchGhost(cell) {
    ensureMCBatchGhost();
    if (!threeBatchGhost) return;
    threeBatchGhost.position.set(cell.x + 0.5, cell.y + 0.5, cell.z + 0.5);
    threeBatchGhost.visible = true;
  }

  function buildBatchPrimitiveNode(type, cell, face) {
    const snapping = mcPlacementMode === 'snap';
    const rotation = snapping
      ? mcSnapRotationForFace(face)
      : { ...mcManualRotation };
    const metrics = mcBlockMetrics(type);
    const extents = mcOrientedExtents(metrics, rotation);
    const node = createShape3D(type, {
      position: {
        x: cell.x + 0.5,
        y: cell.y + extents.y / 2,
        z: cell.z + 0.5
      },
      rotation,
      scale: { x: metrics.scale, y: metrics.scale, z: metrics.scale },
      color: PRIMITIVES_3D[type].blockColor
    });
    return node;
  }

  function buildBatchTemplateClone(template, cell, face) {
    if (!template || !template.payload || !template.payload.node) return null;
    if (!templateFitsSingleBlock(template)) return null;
    const clone = deepClone(template.payload.node);
    reassign3DIds(clone);
    clearTemplateFlags3D(clone);
    const size = template3DSize(template);
    const factor = size && size.max > 1.0001 ? 1 / size.max : 1;
    if (factor !== 1) {
      clone.scale.x = round(clone.scale.x * factor, 6);
      clone.scale.y = round(clone.scale.y * factor, 6);
      clone.scale.z = round(clone.scale.z * factor, 6);
    }
    const baseQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      (clone.rotation.x * Math.PI) / 180,
      (clone.rotation.y * Math.PI) / 180,
      (clone.rotation.z * Math.PI) / 180,
      'XYZ'
    ));
    const modeRotation = mcPlacementMode === 'snap'
      ? mcSnapRotationForFace(face)
      : { ...mcManualRotation };
    const modeQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      (modeRotation.x * Math.PI) / 180,
      (modeRotation.y * Math.PI) / 180,
      (modeRotation.z * Math.PI) / 180,
      'XYZ'
    ));
    const combined = modeQuat.multiply(baseQuat);
    const euler = new THREE.Euler().setFromQuaternion(combined, 'XYZ');
    clone.rotation.x = (euler.x * 180) / Math.PI;
    clone.rotation.y = (euler.y * 180) / Math.PI;
    clone.rotation.z = (euler.z * 180) / Math.PI;
    if (clone.type === 'group') clone.mcCellOutline = true;

    const tempGroup = new THREE.Group();
    const tempObject = build3DObject(clone, tempGroup, false);
    tempGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(tempObject);
    if (box.isEmpty()) {
      tempGroup.remove(tempObject);
      disposeThreeObject(tempObject);
      return null;
    }
    const extents = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const targetCenter = new THREE.Vector3(
      cell.x + 0.5,
      cell.y + extents.y / 2,
      cell.z + 0.5
    );
    clone.position.x += targetCenter.x - center.x;
    clone.position.y += targetCenter.y - center.y;
    clone.position.z += targetCenter.z - center.z;
    tempGroup.remove(tempObject);
    disposeThreeObject(tempObject);
    return clone;
  }

  function fillMCBatch(start, end, type, template) {
    const minX = Math.min(start.cell.x, end.cell.x);
    const minY = Math.min(start.cell.y, end.cell.y);
    const minZ = Math.min(start.cell.z, end.cell.z);
    const maxX = Math.max(start.cell.x, end.cell.x);
    const maxY = Math.max(start.cell.y, end.cell.y);
    const maxZ = Math.max(start.cell.z, end.cell.z);
    const count = (maxX - minX + 1) * (maxY - minY + 1) * (maxZ - minZ + 1);
    if (count > 1024) {
      toast('批量放置范围过大，请缩小到 1024 格以内', 'default', 2400);
      return;
    }
    const rangeBox = new THREE.Box3(
      new THREE.Vector3(minX, minY, minZ),
      new THREE.Vector3(maxX + 1, maxY + 1, maxZ + 1)
    );
    let placed = 0;
    let skipped = 0;
    let removed = 0;
    runChange(() => {
      if (mcBatchReplace) {
        doc.scene3d.nodes = doc.scene3d.nodes.filter((node) => {
          if (node.visible === false || node.locked) return true;
          const object = threeObjectMap.get(node.id);
          if (!object) return true;
          object.updateMatrixWorld(true);
          if (new THREE.Box3().setFromObject(object).intersectsBox(rangeBox)) {
            removed += 1;
            return false;
          }
          return true;
        });
      }
      const cells = [];
      for (let x = minX; x <= maxX; x += 1) {
        for (let y = minY; y <= maxY; y += 1) {
          for (let z = minZ; z <= maxZ; z += 1) {
            const cell = { x, y, z };
            if (mcCellIsFree(cell)) cells.push(cell);
            else skipped += 1;
          }
        }
      }
      for (const cell of cells) {
        if (template) {
          const clone = buildBatchTemplateClone(template, cell, start.face);
          if (!clone) {
            skipped += 1;
            continue;
          }
          clone.name = uniqueDocumentName3D(template.name);
          doc.scene3d.nodes.push(clone);
          placed += 1;
        } else {
          const node = buildBatchPrimitiveNode(type, cell, start.face);
          if (!node) {
            skipped += 1;
            continue;
          }
          doc.scene3d.nodes.push(node);
          placed += 1;
        }
      }
      selection3d = [];
      threeSelectionAnchorId = null;
    });
    mcHoverDirty = true;
    const replaceLabel = mcBatchReplace && removed ? `，替换 ${removed} 个已有物块` : '';
    const skipLabel = skipped ? `，跳过 ${skipped} 格` : '';
    toast(`批量放置完成：填充 ${placed} 格${replaceLabel}${skipLabel}`, placed ? 'success' : 'default', 2400);
  }

  function placeMCTemplateAt(template, target) {
    if (!template || !template.payload || !template.payload.node || typeof THREE === 'undefined') return;
    const cell = target.cell;
    const clone = deepClone(template.payload.node);
    reassign3DIds(clone);
    clearTemplateFlags3D(clone);
    clone.name = uniqueDocumentName3D(template.name);

    const size = template3DSize(template);
    const singleBlock = templateFitsSingleBlock(template);
    if (clone.type === 'group') clone.mcCellOutline = singleBlock;
    const factor = singleBlock && size && size.max > 1.0001 ? 1 / size.max : 1;
    if (factor !== 1) {
      clone.scale.x = round(clone.scale.x * factor, 6);
      clone.scale.y = round(clone.scale.y * factor, 6);
      clone.scale.z = round(clone.scale.z * factor, 6);
    }

    let originalRotateAnchor = null;
    if (!singleBlock && mcPlacementMode === 'rotate') {
      // Original-size groups rotate around the center of their minimum-
      // coordinate vertex block so that reference block stays in the target
      // cell while the rest of the group swings around it.
      const baseGroup = new THREE.Group();
      const baseObject = build3DObject(clone, baseGroup, false);
      baseGroup.updateMatrixWorld(true);
      const baseBox = new THREE.Box3().setFromObject(baseObject);
      if (!baseBox.isEmpty()) {
        const anchor = new THREE.Vector3(
          baseBox.min.x + 0.5,
          baseBox.min.y + 0.5,
          baseBox.min.z + 0.5
        );
        const baseQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
          (clone.rotation.x * Math.PI) / 180,
          (clone.rotation.y * Math.PI) / 180,
          (clone.rotation.z * Math.PI) / 180,
          'XYZ'
        ));
        const manualQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
          (mcManualRotation.x * Math.PI) / 180,
          (mcManualRotation.y * Math.PI) / 180,
          (mcManualRotation.z * Math.PI) / 180,
          'XYZ'
        ));
        const basePosition = new THREE.Vector3(clone.position.x, clone.position.y, clone.position.z);
        const combined = manualQuat.clone().multiply(baseQuat);
        const euler = new THREE.Euler().setFromQuaternion(combined, 'XYZ');
        clone.rotation.x = (euler.x * 180) / Math.PI;
        clone.rotation.y = (euler.y * 180) / Math.PI;
        clone.rotation.z = (euler.z * 180) / Math.PI;
        const offset = basePosition.sub(anchor).applyQuaternion(manualQuat);
        const rotatedPosition = anchor.clone().add(offset);
        clone.position.x = rotatedPosition.x;
        clone.position.y = rotatedPosition.y;
        clone.position.z = rotatedPosition.z;
        originalRotateAnchor = anchor;
      }
      baseGroup.remove(baseObject);
      disposeThreeObject(baseObject);
    }

    if (singleBlock) {
      const baseQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        (clone.rotation.x * Math.PI) / 180,
        (clone.rotation.y * Math.PI) / 180,
        (clone.rotation.z * Math.PI) / 180,
        'XYZ'
      ));
      const modeRotation = mcPlacementMode === 'snap'
        ? mcSnapRotationForFace(target.face)
        : { ...mcManualRotation };
      const modeQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        (modeRotation.x * Math.PI) / 180,
        (modeRotation.y * Math.PI) / 180,
        (modeRotation.z * Math.PI) / 180,
        'XYZ'
      ));
      const combined = modeQuat.multiply(baseQuat);
      const euler = new THREE.Euler().setFromQuaternion(combined, 'XYZ');
      clone.rotation.x = (euler.x * 180) / Math.PI;
      clone.rotation.y = (euler.y * 180) / Math.PI;
      clone.rotation.z = (euler.z * 180) / Math.PI;
    }

    const tempGroup = new THREE.Group();
    const tempObject = build3DObject(clone, tempGroup, false);
    tempGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(tempObject);
    if (box.isEmpty()) {
      tempGroup.remove(tempObject);
      disposeThreeObject(tempObject);
      toast('该自定义物块没有可放置的几何体', 'error', 2200);
      return;
    }
    const center = box.getCenter(new THREE.Vector3());
    let dx;
    let dy;
    let dz;
    if (singleBlock) {
      const extents = box.getSize(new THREE.Vector3());
      const targetCenter = { x: cell.x + 0.5, y: cell.y + 0.5, z: cell.z + 0.5 };
      if (mcPlacementMode === 'snap') {
        const axis = target.face.axis;
        const plane = target.face.sign > 0 ? cell[axis] : cell[axis] + 1;
        targetCenter[axis] = plane + (target.face.sign * extents[axis]) / 2;
      } else {
        targetCenter.y = cell.y + extents.y / 2;
      }
      dx = targetCenter.x - center.x;
      dy = targetCenter.y - center.y;
      dz = targetCenter.z - center.z;
    } else if (mcPlacementMode === 'rotate' && originalRotateAnchor) {
      // Keep the vertex block's center at the center of the target cell.
      dx = cell.x + 0.5 - originalRotateAnchor.x;
      dy = cell.y + 0.5 - originalRotateAnchor.y;
      dz = cell.z + 0.5 - originalRotateAnchor.z;
    } else {
      // Original-size combined objects use the min-coordinate block as the
      // default vertex anchor. On a negative face the opposite corner is
      // used so the object still grows outward from the clicked face.
      dx = cell.x - box.min.x;
      dy = cell.y - box.min.y;
      dz = cell.z - box.min.z;
      if (target.face.axis === 'x' && target.face.sign < 0) dx = (cell.x + 1) - box.max.x;
      if (target.face.axis === 'y' && target.face.sign < 0) dy = (cell.y + 1) - box.max.y;
      if (target.face.axis === 'z' && target.face.sign < 0) dz = (cell.z + 1) - box.max.z;
    }
    clone.position.x += dx;
    clone.position.y += dy;
    clone.position.z += dz;
    const adjustedBox = box.clone().translate(new THREE.Vector3(dx, dy, dz));

    if (!singleBlock) {
      const testBox = adjustedBox.clone().expandByScalar(-0.005);
      threeRoot.updateMatrixWorld(true);
      for (const node of doc.scene3d.nodes) {
        if (node.visible === false) continue;
        const object = threeObjectMap.get(node.id);
        if (!object) continue;
        if (new THREE.Box3().setFromObject(object).intersectsBox(testBox)) {
          tempGroup.remove(tempObject);
          disposeThreeObject(tempObject);
          toast('这个自定义物块放不下，请换一个位置或设为「缩到 1 格」', 'default', 2600);
          return;
        }
      }
    }

    tempGroup.remove(tempObject);
    disposeThreeObject(tempObject);
    runChange(() => {
      doc.scene3d.nodes.push(clone);
      selection3d = [];
    });
    mcHoverDirty = true;
  }

  function placeMCBlockAt(clientX, clientY) {
    if (!mcMode) return;
    const template = getMCTemplate();
    if (!mcBlockType && !template) {
      toast('请先在左侧方块栏或自定义栏选择一个模型', 'default', 2000);
      return;
    }
    const hit = raycastMC(clientX, clientY);
    if (!hit) return;
    const target = mcTargetForHit(hit);
    const cell = target.cell;
    if (cell.y < 0) {
      toast('方块不能放到地面以下', 'default', 2000);
      return;
    }
    if (mcBatchMode) {
      if (template && !templateFitsSingleBlock(template)) {
        clearMCBatchStart();
        toast('批量放置仅支持基础方块和缩到 1 格的自定义物块', 'default', 2600);
        return;
      }
      if (!mcBatchStart) {
        mcBatchStart = {
          cell: { x: cell.x, y: cell.y, z: cell.z },
          face: { axis: target.face.axis, sign: target.face.sign }
        };
        showMCBatchGhost(cell);
        toast('批量放置：已记录起点，再次右键选择对角终点', 'success', 2400);
        return;
      }
      const start = mcBatchStart;
      clearMCBatchStart();
      fillMCBatch(start, target, mcBlockType, template);
      return;
    }
    if (!mcCellIsFree(cell)) {
      toast('这个方块位置已被占用', 'default', 1600);
      return;
    }
    if (template) {
      placeMCTemplateAt(template, target);
      return;
    }
    const type = mcBlockType;
    // The two MC placement modes are exclusive: snap mode aligns the block
    // to the clicked face; rotate mode uses the manual 90° orientation.
    const snapping = mcPlacementMode === 'snap';
    const rotation = snapping
      ? mcSnapRotationForFace(target.face)
      : { ...mcManualRotation };
    const placement = mcComputePlacement(type, target, rotation, snapping);
    runChange(() => {
      const node = createShape3D(type, {
        position: placement.position,
        rotation: placement.rotation,
        scale: { x: placement.metrics.scale, y: placement.metrics.scale, z: placement.metrics.scale },
        color: PRIMITIVES_3D[type].blockColor
      });
      if (node) doc.scene3d.nodes.push(node);
    });
    // The held block type deliberately survives placement, so the next
    // right-click keeps building with the same model.
    mcHoverDirty = true;
  }

  function destroyMCBlockAt(clientX, clientY) {
    if (!mcMode) return;
    const hit = raycastMC(clientX, clientY);
    if (!hit || hit.kind !== 'object') return;
    const node = hit.node;
    if (node.locked) {
      toast('该方块已锁定，请先在图层列表中解锁', 'default', 2200);
      return;
    }
    runChange(() => {
      doc.scene3d.nodes = doc.scene3d.nodes.filter((item) => item.id !== node.id);
      selection3d = selection3d.filter((id) => id !== node.id);
    });
    // Keep the active block type after breaking a block.
    mcHoverDirty = true;
  }

  function update3DBoxSelectUI() {
    if (els.threeBoxSelectBtn) {
      els.threeBoxSelectBtn.classList.toggle('is-on', boxSelect3D);
      els.threeBoxSelectBtn.setAttribute('aria-pressed', String(boxSelect3D));
    }
    if (els.threeViewport) els.threeViewport.classList.toggle('is-box-select', boxSelect3D);
    if (els.threeHint) {
      els.threeHint.innerHTML = boxSelect3D
        ? '<kbd>左键</kbd> 框选 <i></i><kbd>右键</kbd> 平移 <i></i><kbd>滚轮</kbd> 缩放'
        : '<kbd>左键</kbd> 旋转 <i></i><kbd>右键</kbd> 平移 <i></i><kbd>滚轮</kbd> 缩放';
    }
  }

  function set3DBoxSelectMode(next) {
    const active = Boolean(next);
    if (active && mcMode) {
      toast('MC 编辑模式下不可使用 3D 框选', 'default', 2200);
      return;
    }
    if (active === boxSelect3D) return;
    boxSelect3D = active;
    if (threeOrbit && threeOrbit.mouseButtons) {
      threeOrbit.mouseButtons.LEFT = boxSelect3D ? null : THREE.MOUSE.ROTATE;
    }
    if (threeTransform) threeTransform.enabled = !boxSelect3D;
    if (!boxSelect3D) cancelThreeMarquee();
    update3DBoxSelectUI();
    refresh3DSelectionHelpers();
    if (boxSelect3D) toast('框选模式：左键拖拽选择框内对象，右键平移视角', 'default', 2600);
  }

  function project3DNodeCenter(node) {
    if (!threeCamera || !threeRenderer) return null;
    const object = threeObjectMap.get(node.id);
    if (!object) return null;
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) return null;
    const center = box.getCenter(new THREE.Vector3()).project(threeCamera);
    if (!Number.isFinite(center.x) || !Number.isFinite(center.y) || center.z > 1) return null;
    const rect = threeRenderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (center.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-center.y * 0.5 + 0.5) * rect.height
    };
  }

  function beginThreeMarquee(event) {
    if (!els.threeMarquee) return;
    const host = els.threeViewport.getBoundingClientRect();
    threeBoxMarquee = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      hostLeft: host.left,
      hostTop: host.top,
      additive: event.ctrlKey || event.metaKey || event.shiftKey
    };
    els.threeMarquee.hidden = false;
    els.threeMarquee.style.left = `${event.clientX - host.left}px`;
    els.threeMarquee.style.top = `${event.clientY - host.top}px`;
    els.threeMarquee.style.width = '0px';
    els.threeMarquee.style.height = '0px';
    try {
      threeRenderer.domElement.setPointerCapture(event.pointerId);
    } catch (error) {
      // Ignore capture failures.
    }
  }

  function updateThreeMarquee(event) {
    if (!threeBoxMarquee || !els.threeMarquee) return;
    const left = Math.min(threeBoxMarquee.startX, event.clientX) - threeBoxMarquee.hostLeft;
    const top = Math.min(threeBoxMarquee.startY, event.clientY) - threeBoxMarquee.hostTop;
    els.threeMarquee.style.left = `${left}px`;
    els.threeMarquee.style.top = `${top}px`;
    els.threeMarquee.style.width = `${Math.abs(event.clientX - threeBoxMarquee.startX)}px`;
    els.threeMarquee.style.height = `${Math.abs(event.clientY - threeBoxMarquee.startY)}px`;
  }

  function cancelThreeMarquee() {
    if (threeBoxMarquee && threeRenderer) {
      try {
        if (threeRenderer.domElement.hasPointerCapture(threeBoxMarquee.pointerId)) {
          threeRenderer.domElement.releasePointerCapture(threeBoxMarquee.pointerId);
        }
      } catch (error) {
        // Ignore release failures.
      }
    }
    threeBoxMarquee = null;
    if (els.threeMarquee) els.threeMarquee.hidden = true;
  }

  function finishThreeMarquee(event) {
    if (!threeBoxMarquee || event.pointerId !== threeBoxMarquee.pointerId) return false;
    const state = threeBoxMarquee;
    const moved = Math.hypot(event.clientX - state.startX, event.clientY - state.startY) > 4;
    cancelThreeMarquee();
    if (!moved) return false;
    const rect = {
      minX: Math.min(state.startX, event.clientX),
      minY: Math.min(state.startY, event.clientY),
      maxX: Math.max(state.startX, event.clientX),
      maxY: Math.max(state.startY, event.clientY)
    };
    const hits = [];
    for (const node of doc.scene3d.nodes) {
      if (node.visible === false || node.locked) continue;
      const point = project3DNodeCenter(node);
      if (!point) continue;
      if (point.x >= rect.minX && point.x <= rect.maxX && point.y >= rect.minY && point.y <= rect.maxY) {
        hits.push(node.id);
      }
    }
    setSelection3D(hits, state.additive);
    threeClickBlockUntil = performance.now() + 240;
    return true;
  }

  function onThreePointerMove(event) {
    if (mode !== '3d') return;
    if (threeBoxMarquee) {
      updateThreeMarquee(event);
      return;
    }
    mcPointer.x = event.clientX;
    mcPointer.y = event.clientY;
    mcPointer.inside = true;
    if (mcMode) mcHoverDirty = true;
  }

  function onThreePointerLeave() {
    mcPointer.inside = false;
    if (mcMode) mcHoverDirty = true;
  }

  function onThreePointerDown(event) {
    if (mode !== '3d') return;
    if (event.button !== 0 && event.button !== 2) return;
    if (event.button === 2) event.preventDefault();
    mcPointer.x = event.clientX;
    mcPointer.y = event.clientY;
    mcPointer.inside = true;
    if (mcMode) mcHoverDirty = true;
    commitFocusedInspectorField();
    threePointerDown = {
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
      button: event.button
    };
    if (boxSelect3D && event.button === 0) {
      event.preventDefault();
      beginThreeMarquee(event);
    }
  }

  function onThreePointerUp(event) {
    if (mode !== '3d' || !threePointerDown) return;
    const down = threePointerDown;
    if (threeBoxMarquee && event.pointerId === threeBoxMarquee.pointerId) {
      if (finishThreeMarquee(event)) {
        threePointerDown = null;
        return;
      }
    }
    threePointerDown = null;
    if (event.pointerId !== down.pointerId || event.button !== down.button) return;
    if (performance.now() < threeClickBlockUntil) return;
    if (threeTransform && (threeTransform.dragging || threeTransform.axis)) return;
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return;
    if (mcMode) {
      if (down.button === 2) placeMCBlockAt(event.clientX, event.clientY);
      else destroyMCBlockAt(event.clientX, event.clientY);
      return;
    }
    if (down.button !== 0) return;
    const id = pick3D(event.clientX, event.clientY);
    if (id) {
      const node = findTop3DNode(id);
      if (!node) return;
      if (node.locked) {
        toast('该 3D 对象已锁定，请先在图层列表中解锁', 'default', 2200);
        return;
      }
      if (event.ctrlKey || event.metaKey) {
        toggleSelection3D(id);
      } else if (event.shiftKey) {
        const anchor = threeSelectionAnchorId && selection3d.includes(threeSelectionAnchorId)
          ? threeSelectionAnchorId
          : selection3d[0];
        if (anchor && anchor !== id) select3DRange(anchor, id);
        else setSelection3D([id]);
      } else {
        setSelection3D([id]);
      }
      return;
    }
    if (!event.shiftKey && !event.ctrlKey && !event.metaKey && selection3d.length) {
      selection3d = [];
      threeSelectionAnchorId = null;
      refresh3DSelectionUI();
    }
  }

  function begin3DGesture() {
    if (mode !== '3d' || !threeTransform || !threeTransform.object) return;
    threeGestureBefore = captureDocument();
    threeGestureBefore2D = [...selection];
    threeGestureBefore3D = [...selection3d];
    if (threeOrbit) threeOrbit.enabled = false;
  }

  function on3DObjectChange() {
    if (mode !== '3d' || !threeTransform || !threeTransform.object) return;
    const nodes = selected3DNodes();
    if (nodes.length !== 1) return;
    const node = nodes[0];
    if (node.locked) return;
    const object = threeTransform.object;
    node.position = {
      x: object.position.x,
      y: object.position.y,
      z: object.position.z
    };
    node.rotation = {
      x: (object.rotation.x * 180) / Math.PI,
      y: (object.rotation.y * 180) / Math.PI,
      z: (object.rotation.z * 180) / Math.PI
    };
    node.scale = {
      x: Math.max(0.05, object.scale.x),
      y: Math.max(0.05, object.scale.y),
      z: Math.max(0.05, object.scale.z)
    };
    object.scale.set(node.scale.x, node.scale.y, node.scale.z);
    update3DInspectorValues(node);
    update3DSelectionHelperGeometry();
    update3DStatus();
  }

  function end3DGesture() {
    if (threeOrbit) threeOrbit.enabled = true;
    if (threeGestureBefore && threeGestureBefore !== captureDocument()) {
      pushPast(threeGestureBefore, threeGestureBefore2D, threeGestureBefore3D);
      scheduleSave();
      updateHistoryUI();
    }
    threeGestureBefore = null;
    threeClickBlockUntil = performance.now() + 180;
    if (mode === '3d') {
      renderLayers();
      update3DStatus();
    }
  }

  function updateThreeTranslationSnap() {
    if (!threeTransform) return;
    threeTransform.setTranslationSnap(shiftDown ? 0.05 : (snap3D ? 0.25 : null));
  }

  function configureThreeSnap() {
    if (!threeTransform) return;
    updateThreeTranslationSnap();
    threeTransform.setRotationSnap(snap3D ? Math.PI / 12 : null);
    threeTransform.setScaleSnap(snap3D ? 0.1 : null);
    update3DTransformUI();
  }

  function setTransformMode3D(nextMode) {
    if (!['translate', 'rotate', 'scale'].includes(nextMode)) return;
    transformMode3D = nextMode;
    if (threeTransform) {
      threeTransform.setMode(nextMode);
      threeTransform.visible = Boolean(threeTransform.object);
    }
    update3DTransformUI();
  }

  function updateOrbitLimitUI() {
    if (!els.threeFreeOrbitBtn) return;
    els.threeFreeOrbitBtn.classList.toggle('is-on', freeOrbit3D);
    els.threeFreeOrbitBtn.setAttribute('aria-pressed', String(freeOrbit3D));
    els.threeFreeOrbitBtn.title = freeOrbit3D
      ? '恢复视角旋转限制'
      : '关闭视角旋转限制，可仰视';
  }

  function applyOrbitLimits() {
    if (!threeOrbit) return;
    threeOrbit.maxPolarAngle = freeOrbit3D ? Math.PI - 0.001 : Math.PI * 0.495;
    threeOrbit.update();
    updateOrbitLimitUI();
  }

  function setFreeOrbit3D(next) {
    freeOrbit3D = Boolean(next);
    applyOrbitLimits();
  }

  function setSnap3D(next) {
    snap3D = Boolean(next);
    configureThreeSnap();
  }

  function update3DInspectorValues(node) {
    if (!node) return;
    for (const group of ['position', 'rotation', 'scale']) {
      for (const axis of ['x', 'y', 'z']) {
        const input = els.inspectorScroll.querySelector(`input[data-3d-prop="${group}"][data-axis="${axis}"]`);
        if (input && document.activeElement !== input) {
          input.value = formatNumber(node[group][axis], 2);
        }
      }
    }
  }

  function update3DNodeAppearance(node) {
    if (!threeInitialized || !node || node.type === 'group') return;
    const object = threeObjectMap.get(node.id);
    if (!object || !object.material) return;
    const material = object.material;
    material.color.set(toHex6(node.color, '#6467F2'));
    material.color.convertSRGBToLinear();
    material.roughness = clamp(node.roughness, 0, 1);
    material.metalness = clamp(node.metalness, 0, 1);
    material.opacity = clamp(node.opacity, 0, 1);
    const transparent = node.opacity < 0.995;
    if (material.transparent !== transparent) {
      material.transparent = transparent;
      material.needsUpdate = true;
    }
    material.depthWrite = node.opacity > 0.45;
  }

  function updateThreeBackgroundLive() {
    updateThreeBackground();
  }

  function get3DBoxForObjects(objects) {
    if (!window.THREE || !objects.length) return null;
    const box = new THREE.Box3();
    let count = 0;
    for (const object of objects) {
      if (!object) continue;
      box.expandByObject(object);
      count += 1;
    }
    return count ? box : null;
  }

  function frame3DBox(box, padding = 1.5) {
    if (!box || box.isEmpty() || !threeCamera || !threeOrbit) {
      reset3DView();
      return;
    }
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxSize = Math.max(size.x, size.y, size.z, 0.8);
    let direction = threeCamera.position.clone().sub(threeOrbit.target);
    if (direction.lengthSq() < 0.001) direction.set(1, 0.8, 1.2);
    direction.normalize();
    const fov = (threeCamera.fov * Math.PI) / 180;
    let distance = (maxSize / 2) / Math.tan(fov / 2);
    distance = Math.max(2.4, distance * padding);
    threeOrbit.target.copy(center);
    threeCamera.position.copy(center).addScaledVector(direction, distance);
    threeCamera.near = Math.max(0.02, distance / 120);
    threeCamera.far = Math.max(120, distance * 12);
    threeCamera.updateProjectionMatrix();
    threeOrbit.update();
  }

  function fit3DView() {
    if (!threeInitialized) return;
    const objects = doc.scene3d.nodes
      .filter((node) => node.visible !== false)
      .map((node) => threeObjectMap.get(node.id))
      .filter(Boolean);
    const box = get3DBoxForObjects(objects);
    if (box) frame3DBox(box, 1.45);
    else reset3DView();
  }

  function focus3DSelection() {
    if (!threeInitialized) return;
    const objects = selected3DNodes()
      .filter((node) => node.visible !== false)
      .map((node) => threeObjectMap.get(node.id))
      .filter(Boolean);
    const box = get3DBoxForObjects(objects);
    if (box) frame3DBox(box, 1.8);
    else fit3DView();
  }

  function reset3DView() {
    if (!threeCamera || !threeOrbit) return;
    threeCamera.position.set(6.4, 5, 8.3);
    threeCamera.near = 0.05;
    threeCamera.far = 220;
    threeCamera.updateProjectionMatrix();
    threeOrbit.target.set(0, 0.9, 0);
    threeOrbit.update();
  }

  function add3DObject(type) {
    if (!PRIMITIVES_3D[type]) return;
    if (mcMode && mode === '3d') {
      setMCBlockType(type);
      return;
    }
    if (mode !== '3d') {
      setMode('3d');
      if (mode !== '3d') return;
    }
    const restHeight = PRIMITIVES_3D[type].restHeight;
    const target = threeOrbit ? threeOrbit.target : new THREE.Vector3(0, 0.9, 0);
    let position = {
      x: target.x,
      y: restHeight,
      z: target.z
    };
    if (threeCamera) {
      const forward = new THREE.Vector3();
      threeCamera.getWorldDirection(forward);
      if (forward.y < -0.0001) {
        const distance = (restHeight - threeCamera.position.y) / forward.y;
        if (distance > 0) {
          position = {
            x: threeCamera.position.x + forward.x * distance,
            y: restHeight,
            z: threeCamera.position.z + forward.z * distance
          };
        }
      }
    }
    runChange(() => {
      const node = createShape3D(type, {
        position,
        color: nextPaletteColor3D(),
        rotation: { x: 0, y: 0, z: 0 }
      });
      doc.scene3d.nodes.push(node);
      selection3d = [node.id];
      transformMode3D = 'translate';
    });
    if (threeTransform) threeTransform.setMode(transformMode3D);
    update3DTransformUI();
  }

  function delete3DSelection() {
    if (!selection3d.length) return;
    runChange(() => {
      const ids = new Set(selection3d);
      doc.scene3d.nodes = doc.scene3d.nodes.filter((node) => !ids.has(node.id));
      selection3d = [];
    });
  }

  function unique3DCopyName(base, names = new Set(collect3DNodes(doc.scene3d.nodes).map((node) => node.name))) {
    let candidate = `${base} 副本`;
    let index = 2;
    while (names.has(candidate)) {
      candidate = `${base} 副本 ${index}`;
      index += 1;
    }
    return candidate;
  }

  function create3DClipboardSnapshot() {
    const nodes = selected3DNodes();
    if (!nodes.length) return null;
    let center = null;
    const objects = nodes.map((node) => threeObjectMap.get(node.id)).filter(Boolean);
    if (objects.length) {
      const box = get3DBoxForObjects(objects);
      if (box) {
        const point = box.getCenter(new THREE.Vector3());
        center = { x: point.x, z: point.z };
      }
    }
    if (!center) {
      const x = nodes.reduce((total, node) => total + node.position.x, 0) / nodes.length;
      const z = nodes.reduce((total, node) => total + node.position.z, 0) / nodes.length;
      center = { x, z };
    }
    return { nodes: nodes.map(deepClone), center };
  }

  function copySelection3D() {
    const snapshot = create3DClipboardSnapshot();
    if (!snapshot) {
      toast('请先选择要复制的 3D 对象', 'default', 1800);
      return;
    }
    clipboard3D = snapshot;
    toast(`已复制 ${snapshot.nodes.length} 个 3D 对象`, 'success', 1600);
  }

  function cutSelection3D() {
    const snapshot = create3DClipboardSnapshot();
    if (!snapshot) {
      toast('请先选择要剪切的 3D 对象', 'default', 1800);
      return;
    }
    clipboard3D = snapshot;
    runChange(() => {
      const ids = new Set(selection3d);
      doc.scene3d.nodes = doc.scene3d.nodes.filter((node) => !ids.has(node.id));
      selection3d = [];
    });
    toast(`已剪切 ${snapshot.nodes.length} 个 3D 对象`, 'success', 1600);
  }

  function pasteClipboard3D() {
    if (!clipboard3D || !clipboard3D.nodes.length) {
      toast('3D 剪贴板为空', 'default', 1600);
      return;
    }
    const target = threeOrbit && threeOrbit.target
      ? { x: threeOrbit.target.x, z: threeOrbit.target.z }
      : { x: 0, z: 0 };
    const source = clipboard3D.center || { x: 0, z: 0 };
    const dx = target.x - source.x;
    const dz = target.z - source.z;
    runChange(() => {
      const names = new Set(collect3DNodes(doc.scene3d.nodes).map((node) => node.name));
      const clones = [];
      for (const node of clipboard3D.nodes) {
        const clone = deepClone(node);
        reassign3DIds(clone);
        clone.name = unique3DCopyName(node.name, names);
        names.add(clone.name);
        clone.position.x += dx;
        clone.position.z += dz;
        doc.scene3d.nodes.push(clone);
        clones.push(clone);
      }
      selection3d = clones.map((clone) => clone.id);
    });
    toast(`已粘贴 ${clipboard3D.nodes.length} 个 3D 对象`, 'success', 1800);
  }

  function duplicate3DSelection() {
    const nodes = selected3DNodes();
    if (!nodes.length) return;
    runChange(() => {
      const clones = [];
      for (const node of nodes) {
        const clone = deepClone(node);
        reassign3DIds(clone);
        clone.name = unique3DCopyName(node.name);
        clone.position.x += 0.8;
        clone.position.z += 0.8;
        clones.push(clone);
        doc.scene3d.nodes.push(clone);
      }
      selection3d = clones.map((node) => node.id);
    });
    toast(`已复制 ${nodes.length} 个 3D 对象`, 'success', 1800);
  }

  function group3DSelection() {
    const nodes = selected3DNodes();
    if (nodes.length < 2 || !threeInitialized) return;
    const objects = nodes.map((node) => threeObjectMap.get(node.id)).filter(Boolean);
    const box = get3DBoxForObjects(objects);
    if (!box) return;
    const center = box.getCenter(new THREE.Vector3());
    runChange(() => {
      const ordered = [...doc.scene3d.nodes].filter((node) => selection3d.includes(node.id));
      const maxIndex = Math.max(...ordered.map((node) => doc.scene3d.nodes.indexOf(node)));
      const children = ordered.map((node) => {
        const clone = deepClone(node);
        clone.position.x -= center.x;
        clone.position.y -= center.y;
        clone.position.z -= center.z;
        return clone;
      });
      const group = createGroup3D(children, next3DName('group'), center);
      const selectedSet = new Set(ordered.map((node) => node.id));
      const beforeIndexCount = doc.scene3d.nodes
        .slice(0, maxIndex + 1)
        .filter((node) => !selectedSet.has(node.id)).length;
      doc.scene3d.nodes = doc.scene3d.nodes.filter((node) => !selectedSet.has(node.id));
      doc.scene3d.nodes.splice(clamp(beforeIndexCount, 0, doc.scene3d.nodes.length), 0, group);
      selection3d = [group.id];
    });
    toast('已将所选 3D 对象组合', 'success', 1600);
  }

  function ungroup3DSelection() {
    const groups = selected3DNodes().filter((node) => node.type === 'group');
    if (!groups.length || !threeInitialized) return;
    runChange(() => {
      const newSelection = [];
      for (const group of groups) {
        const groupIndex = doc.scene3d.nodes.findIndex((node) => node.id === group.id);
        if (groupIndex < 0) continue;
        const groupQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(
          (group.rotation.x * Math.PI) / 180,
          (group.rotation.y * Math.PI) / 180,
          (group.rotation.z * Math.PI) / 180,
          'XYZ'
        ));
        const groupMatrix = new THREE.Matrix4().compose(
          new THREE.Vector3(group.position.x, group.position.y, group.position.z),
          groupQuaternion,
          new THREE.Vector3(group.scale.x, group.scale.y, group.scale.z)
        );
        const children = (group.children || []).map((child) => {
          const clone = deepClone(child);
          const childQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(
            (clone.rotation.x * Math.PI) / 180,
            (clone.rotation.y * Math.PI) / 180,
            (clone.rotation.z * Math.PI) / 180,
            'XYZ'
          ));
          const childMatrix = new THREE.Matrix4().compose(
            new THREE.Vector3(clone.position.x, clone.position.y, clone.position.z),
            childQuaternion,
            new THREE.Vector3(clone.scale.x, clone.scale.y, clone.scale.z)
          );
          const worldMatrix = new THREE.Matrix4().multiplyMatrices(groupMatrix, childMatrix);
          const position = new THREE.Vector3();
          const quaternion = new THREE.Quaternion();
          const scale = new THREE.Vector3();
          worldMatrix.decompose(position, quaternion, scale);
          const euler = new THREE.Euler().setFromQuaternion(quaternion, 'XYZ');
          clone.position = { x: position.x, y: position.y, z: position.z };
          clone.rotation = {
            x: (euler.x * 180) / Math.PI,
            y: (euler.y * 180) / Math.PI,
            z: (euler.z * 180) / Math.PI
          };
          clone.scale = { x: scale.x, y: scale.y, z: scale.z };
          if (group.visible === false) clone.visible = false;
          if (group.locked) clone.locked = true;
          newSelection.push(clone.id);
          return clone;
        });
        doc.scene3d.nodes.splice(groupIndex, 1, ...children);
      }
      doc.scene3d.nodes = doc.scene3d.nodes.filter((node) => node.type !== 'group' || (node.children || []).length > 0);
      selection3d = newSelection.filter((id) => doc.scene3d.nodes.some((node) => node.id === id));
    });
    toast('已拆分 3D 组合', 'success', 1600);
  }

  function drop3DSelectionToFloor() {
    const nodes = selected3DNodes();
    if (!nodes.length || !threeInitialized) return;
    runChange(() => {
      for (const node of nodes) {
        const object = threeObjectMap.get(node.id);
        if (!object) continue;
        object.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(object);
        if (!box.isEmpty()) node.position.y -= box.min.y;
      }
    });
  }

  function center3DSelection() {
    const nodes = selected3DNodes();
    if (!nodes.length || !threeInitialized) return;
    const objects = nodes.map((node) => threeObjectMap.get(node.id)).filter(Boolean);
    const box = get3DBoxForObjects(objects);
    if (!box) return;
    const center = box.getCenter(new THREE.Vector3());
    runChange(() => {
      for (const node of nodes) {
        node.position.x -= center.x;
        node.position.z -= center.z;
      }
    });
  }

  function selectAll3D() {
    selection3d = doc.scene3d.nodes
      .filter((node) => node.visible !== false && !node.locked)
      .map((node) => node.id);
    threeSelectionAnchorId = selection3d[0] || null;
    refresh3DSelectionUI();
  }

  function apply3DMaterialPreset(preset) {
    const node = selected3DNodes()[0];
    if (!node || node.type === 'group' || !MATERIAL_PRESETS_3D[preset]) return;
    runChange(() => {
      const values = MATERIAL_PRESETS_3D[preset];
      node.roughness = values.roughness;
      node.metalness = values.metalness;
      node.opacity = values.opacity;
    });
  }

  function toggle3DSceneSetting(key) {
    if (!['grid', 'shadows'].includes(key)) return;
    runChange(() => {
      doc.scene3d[key] = !doc.scene3d[key];
    });
  }

  function tidy3DScene() {
    if (!doc.scene3d.nodes.length) {
      toast('3D 场景还没有对象', 'default', 1800);
      return;
    }
    let removed = 0;
    runChange(() => {
      const clean = (nodes) => nodes.filter((node) => {
        if (node.type === 'group') {
          node.children = clean(node.children || []);
          if (!node.children.length) {
            removed += 1;
            return false;
          }
        }
        return true;
      });
      doc.scene3d.nodes = clean(doc.scene3d.nodes);
      selection3d = sanitize3DSelection(selection3d);
    });
    if (!removed) toast('3D 图层已经很整洁了', 'success', 1600);
    else toast(`已清理 ${removed} 个空 3D 组合`, 'success', 1800);
  }

  function buildExample3DScene() {
    const nodes = [];
    const make = (type, options) => {
      const node = createShape3D(type, { ...options, namesFrom: nodes });
      nodes.push(node);
      return node;
    };
    make('box', {
      name: '核心方块',
      position: { x: 0, y: 0.8, z: 0 },
      scale: { x: 1.15, y: 1.15, z: 1.15 },
      rotation: { x: 0, y: 24, z: 0 },
      color: '#2A3150',
      roughness: 0.32,
      metalness: 0.18
    });
    make('sphere', {
      name: '珊瑚球体',
      position: { x: -2.15, y: 1, z: 1.35 },
      scale: { x: 0.92, y: 0.92, z: 0.92 },
      color: '#FF7D5E',
      roughness: 0.24,
      metalness: 0.04
    });
    make('cylinder', {
      name: '青绿圆柱',
      position: { x: 2.1, y: 0.9, z: -0.75 },
      scale: { x: 0.86, y: 0.86, z: 0.86 },
      color: '#22B9A0',
      roughness: 0.38,
      metalness: 0.06
    });
    make('cone', {
      name: '琥珀圆锥',
      position: { x: 1.55, y: 1, z: 2.05 },
      scale: { x: 0.82, y: 0.82, z: 0.82 },
      rotation: { x: 0, y: -16, z: 0 },
      color: '#F2B441',
      roughness: 0.42,
      metalness: 0.02
    });
    make('torus', {
      name: '圆环',
      position: { x: -1.55, y: 0.34, z: 2.15 },
      scale: { x: 0.9, y: 0.9, z: 0.9 },
      color: '#E85D9A',
      roughness: 0.22,
      metalness: 0.12
    });
    return createScene3D({
      nodes,
      background: '#E9EDF4',
      grid: true,
      shadows: true
    });
  }

  function numeric3DField(group, axis, value, options = {}) {
    const suffix = options.suffix || '';
    const min = options.min !== undefined ? ` min="${options.min}"` : '';
    const max = options.max !== undefined ? ` max="${options.max}"` : '';
    return `
      <label class="field">
        <span class="field-label">${axis.toUpperCase()}</span>
        <span class="input-shell">
          <input type="number" data-3d-prop="${group}" data-axis="${axis}" value="${escapeAttr(formatNumber(value, 2))}" step="${options.step || 0.1}"${min}${max} spellcheck="false">
          ${suffix ? `<span class="suffix">${escapeHTML(suffix)}</span>` : ''}
        </span>
      </label>`;
  }

  function transform3DSection(node) {
    return `
      <div class="inspector-section">
        <div class="section-heading">变换 <span class="heading-extra">世界坐标</span></div>
        <div class="field-subhead">位置</div>
        <div class="field-grid three">
          ${numeric3DField('position', 'x', node.position.x)}
          ${numeric3DField('position', 'y', node.position.y)}
          ${numeric3DField('position', 'z', node.position.z)}
        </div>
        <div class="field-subhead">旋转</div>
        <div class="field-grid three">
          ${numeric3DField('rotation', 'x', node.rotation.x, { suffix: '°', step: 1 })}
          ${numeric3DField('rotation', 'y', node.rotation.y, { suffix: '°', step: 1 })}
          ${numeric3DField('rotation', 'z', node.rotation.z, { suffix: '°', step: 1 })}
        </div>
        <div class="field-subhead">缩放</div>
        <div class="field-grid three">
          ${numeric3DField('scale', 'x', node.scale.x, { suffix: '×', min: 0.05, max: 20 })}
          ${numeric3DField('scale', 'y', node.scale.y, { suffix: '×', min: 0.05, max: 20 })}
          ${numeric3DField('scale', 'z', node.scale.z, { suffix: '×', min: 0.05, max: 20 })}
        </div>
      </div>`;
  }

  function range3DRow(label, key, value, options = {}) {
    const percent = Math.round(clamp(value, 0, 1) * 100);
    return `
      <div class="range-row">
        <span class="range-label">${escapeHTML(label)}</span>
        <input type="range" data-3d-range="${key}" min="0" max="100" step="1" value="${percent}" style="--fill:${percent}%" aria-label="${escapeAttr(label)}">
        <span class="range-value">${percent}%</span>
      </div>`;
  }

  function materialPresetFor(node) {
    if (node.opacity < 0.6) return 'glass';
    if (node.metalness >= 0.5) return 'metal';
    if (node.roughness <= 0.3) return 'gloss';
    return 'matte';
  }

  function render3DWelcomeInspector() {
    const scene = doc.scene3d;
    const background = toHex6(scene.background, '#E9EDF4');
    return `
      <div class="welcome-head">
        <span class="welcome-kicker">${mcMode ? 'MC BLOCK EDITOR' : 'SPACE COMPOSER'}</span>
        <h2>${mcMode ? '方块编辑模式' : '把形状，放进空间'}</h2>
        <p>${mcMode
          ? '在左侧方块栏选择模型，右键连续放置，左键破坏。默认保留已有物块尺寸；可在顶部系统设置中开启「进入 MC 时缩放单体」。'
          : '添加基本体块，用三轴控制柄移动、旋转与缩放；让光影和材质塑造立体构图。'}</p>
      </div>

      <div class="inspector-section">
        <div class="section-heading">3D 场景 <span class="heading-extra">环境</span></div>
        <div class="color-row">
          <span class="color-label"><span class="tiny-check" style="background:${escapeAttr(background)}"></span>背景</span>
          <span class="color-control">
            <label class="swatch" style="--swatch:${escapeAttr(background)}" title="3D 场景背景色">
              <input type="color" data-3d-scene-color value="${escapeAttr(background)}" aria-label="3D 场景背景色">
            </label>
            <input class="hex-input" type="text" data-3d-scene-hex value="${escapeAttr(background)}" spellcheck="false" aria-label="3D 场景背景色值">
          </span>
        </div>
        <div class="three-scene-presets">
          ${SCENE3D_BACKGROUNDS.map((color) => `<button type="button" class="scene-swatch" data-3d-bg="${escapeAttr(color)}" style="--scene-color:${escapeAttr(color)}" title="${escapeAttr(color)}"></button>`).join('')}
        </div>
        <div class="toggle-row" style="margin-top:8px">
          <span>地面网格<small>辅助判断空间位置</small></span>
          <button type="button" class="switch${scene.grid ? ' is-on' : ''}" data-3d-scene-toggle="grid" aria-pressed="${scene.grid}" aria-label="切换地面网格"></button>
        </div>
        <div class="toggle-row">
          <span>柔和阴影<small>增强体块的空间关系</small></span>
          <button type="button" class="switch${scene.shadows ? ' is-on' : ''}" data-3d-scene-toggle="shadows" aria-pressed="${scene.shadows}" aria-label="切换阴影"></button>
        </div>
      </div>

      <div class="inspector-section">
        <div class="section-heading">场景概览</div>
        <div class="stat-row">
          <div class="stat"><strong>${count3DShapes()}</strong><span>3D 体块</span></div>
          <div class="stat"><strong>${count3DGroups()}</strong><span>组合</span></div>
          <div class="stat"><strong>${Math.round(selected3DNodes().length)}</strong><span>已选择</span></div>
        </div>
      </div>

      <div class="inspector-section">
        <div class="section-heading">${mcMode ? '放置规则' : '进入空间'}</div>
        <div class="inspector-note">
          <svg class="icon"><use href="#i-cube"></use></svg>
          <span>${mcMode
            ? '左键点击方块破坏；右键点击方块表面或地面放置。所选方块会保持选中，可一直放置；按 <b>Esc</b> 或点击“取消选择”结束。'
            : '从左侧添加体块；选择对象后，场景中会出现移动、旋转与缩放控制轴。按住 <b>Ctrl</b> 点击可多选；先选一个对象，再按住 <b>Shift</b> 点击另一个，可选中两者为对角范围的物块。'}</span>
        </div>
        ${mcMode ? `<div class="inspector-note" style="margin-top:7px">
          <svg class="icon"><use href="#i-snap"></use></svg>
          <span>MC 面板的 <b>吸附 / 旋转</b> 滑块用于基础方块和全部自定义物块，包括「按原样」组合。<b>吸附模式</b>下以点击的放置面为地面；<b>旋转模式</b>下用 X/Y/Z 调整朝向，组合图形的小窗会跟随视角与朝向实时旋转。「按原样」组合的旋转以三轴最小坐标顶点块的中心为参照，顶点块保持在放置格内。从普通 3D 进入 MC 默认保留已有物块尺寸；可在顶部的系统设置中开启单体缩放。组合图形始终保留原大小。</span>
        </div>
        <div class="inspector-note" style="margin-top:7px">
          <svg class="icon"><use href="#i-cube"></use></svg>
          <span><b>批量放置</b>开启后，第一次右键只记录起点并显示半透明虚块，第二次右键填充两个位置为对角的全部格子；<b>替换已有</b>开启时会先清掉范围内的已有物块再填充。</span>
        </div>` : ''}
        <div class="action-grid" style="margin-top:9px">
          <button type="button" class="action-btn is-accent" data-3d-action="load-example"><svg class="icon"><use href="#i-shapes"></use></svg>载入 3D 示例</button>
          <button type="button" class="action-btn" data-3d-action="select-all"><svg class="icon"><use href="#i-select"></use></svg>全选对象</button>
          <button type="button" class="action-btn" data-3d-action="fit-view"><svg class="icon"><use href="#i-fit"></use></svg>适应场景</button>
          <button type="button" class="action-btn" data-3d-action="open-help"><svg class="icon"><use href="#i-help"></use></svg>快捷键</button>
        </div>
      </div>`;
  }

  function render3DMultiInspector(nodes) {
    const shapes = nodes.reduce((total, node) => total + (node.type === 'group' ? count3DShapes(node.children || []) : 1), 0);
    return `
      <div class="selection-head">
        <div class="selection-icon is-group"><svg class="icon"><use href="#i-cube"></use></svg></div>
        <div class="selection-title">
          <span class="selection-name" style="pointer-events:none">已选择 ${nodes.length} 个对象</span>
          <span class="selection-type">Ctrl 点击增减选择 · Shift 点击范围选择 · Ctrl+G 组合</span>
        </div>
        <button type="button" class="icon-btn" data-3d-action="delete" title="删除所选" aria-label="删除所选">
          <svg class="icon"><use href="#i-trash"></use></svg>
        </button>
      </div>

      <div class="inspector-section">
        <div class="section-heading">选区</div>
        <div class="stat-row">
          <div class="stat"><strong>${nodes.length}</strong><span>选中对象</span></div>
          <div class="stat"><strong>${shapes}</strong><span>体块</span></div>
          <div class="stat"><strong>${nodes.filter((node) => node.type === 'group').length}</strong><span>组合</span></div>
        </div>
        <div class="inspector-note" style="margin-top:11px">
          <svg class="icon"><use href="#i-move3d"></use></svg>
          <span>多选状态下不显示单对象控制轴。可组合为一个整体后，再用控制轴统一变换。</span>
        </div>
      </div>

      <div class="inspector-section">
        <div class="section-heading">操作</div>
        <div class="action-grid">
          <button type="button" class="action-btn is-accent" data-3d-action="group"><svg class="icon"><use href="#i-group"></use></svg>组合</button>
          <button type="button" class="action-btn" data-3d-action="duplicate"><svg class="icon"><use href="#i-copy"></use></svg>复制所选</button>
          <button type="button" class="action-btn" data-3d-action="focus"><svg class="icon"><use href="#i-fit"></use></svg>聚焦所选</button>
          <button type="button" class="action-btn" data-3d-action="save-template"><svg class="icon"><use href="#i-template"></use></svg>存为模板</button>
          <button type="button" class="action-btn" data-3d-action="merge-template" title="将所选对象组合为一个整体并保存到自定义模板"><svg class="icon"><use href="#i-template"></use></svg>合并为整体</button>
          <button type="button" class="action-btn is-danger" data-3d-action="delete"><svg class="icon"><use href="#i-trash"></use></svg>删除所选</button>
        </div>
        <div class="action-grid" style="margin-top:7px">
          <button type="button" class="action-btn" data-3d-action="floor"><svg class="icon"><use href="#i-floor"></use></svg>分别落地</button>
          <button type="button" class="action-btn" data-3d-action="center"><svg class="icon"><use href="#i-align-center"></use></svg>水平居中</button>
        </div>
      </div>`;
  }

  function render3DSingleInspector(node) {
    const isGroup = node.type === 'group';
    const typeLabel = isGroup
      ? `组合 · ${(node.children || []).length} 个体块`
      : `${PRIMITIVES_3D[node.type].label} · 3D 对象`;
    const preset = isGroup ? null : materialPresetFor(node);
    return `
      <div class="selection-head">
        <div class="selection-icon${isGroup ? ' is-group' : ''}">
          <svg class="icon"><use href="#${isGroup ? 'i-group' : PRIMITIVES_3D[node.type].icon}"></use></svg>
        </div>
        <div class="selection-title">
          <input class="selection-name" type="text" data-3d-name value="${escapeAttr(node.name)}" maxlength="48" spellcheck="false" aria-label="3D 对象名称">
          <span class="selection-type">${escapeHTML(typeLabel)}${node.locked ? ' · 已锁定' : ''}</span>
        </div>
        <button type="button" class="icon-btn" data-3d-action="delete" title="删除所选 (Del)" aria-label="删除所选">
          <svg class="icon"><use href="#i-trash"></use></svg>
        </button>
      </div>

      ${transform3DSection(node)}

      ${isGroup ? `
        <div class="inspector-section">
          <div class="section-heading">组合 <span class="heading-extra">整体变换</span></div>
          <div class="inspector-note">
            <svg class="icon"><use href="#i-group"></use></svg>
            <span>组合内包含 ${(node.children || []).length} 个体块；移动、旋转和缩放会作用于整个组合。</span>
          </div>
        </div>` : `
        <div class="inspector-section">
          <div class="section-heading">材质 <span class="heading-extra">外观</span></div>
          <div class="color-row">
            <span class="color-label"><span class="tiny-check" style="background:${escapeAttr(node.color)}"></span>颜色</span>
            <span class="color-control">
              <label class="swatch" style="--swatch:${escapeAttr(node.color)}" title="对象颜色">
                <input type="color" data-3d-color value="${escapeAttr(toHex6(node.color, '#6467F2'))}" aria-label="3D 对象颜色">
              </label>
              <input class="hex-input" type="text" data-3d-hex value="${escapeAttr(toHex6(node.color, '#6467F2'))}" spellcheck="false" aria-label="3D 对象颜色值">
            </span>
          </div>
          <div class="material-grid">
            ${[['matte', '哑光'], ['gloss', '亮面'], ['metal', '金属'], ['glass', '玻璃']].map(([key, label]) => `<button type="button" class="material-btn${preset === key ? ' is-active' : ''}" data-3d-material="${key}">${label}</button>`).join('')}
          </div>
          ${range3DRow('不透明度', 'opacity', node.opacity)}
          ${range3DRow('金属度', 'metalness', node.metalness)}
          ${range3DRow('粗糙度', 'roughness', node.roughness)}
        </div>`}

      <div class="inspector-section">
        <div class="section-heading">操作</div>
        <div class="action-grid">
          <button type="button" class="action-btn" data-3d-action="duplicate"><svg class="icon"><use href="#i-copy"></use></svg>复制</button>
          <button type="button" class="action-btn" data-3d-action="focus"><svg class="icon"><use href="#i-fit"></use></svg>聚焦所选</button>
          <button type="button" class="action-btn${isGroup ? ' is-accent' : ''}" data-3d-action="${isGroup ? 'ungroup' : 'floor'}"><svg class="icon"><use href="#${isGroup ? 'i-ungroup' : 'i-floor'}"></use></svg>${isGroup ? '取消组合' : '落地'}</button>
          <button type="button" class="action-btn" data-3d-action="save-template"><svg class="icon"><use href="#i-template"></use></svg>存为模板</button>
          <button type="button" class="action-btn is-danger" data-3d-action="delete"><svg class="icon"><use href="#i-trash"></use></svg>删除</button>
        </div>
        ${isGroup ? '' : '<div class="action-grid" style="margin-top:7px"><button type="button" class="action-btn" data-3d-action="center"><svg class="icon"><use href="#i-align-center"></use></svg>水平居中</button><button type="button" class="action-btn" data-3d-action="fit-view"><svg class="icon"><use href="#i-fit"></use></svg>适应场景</button></div>'}
      </div>`;
  }

  function render3DInspector() {
    if (!doc) return;
    const nodes = selected3DNodes();
    if (!nodes.length) {
      els.inspectorScroll.innerHTML = render3DWelcomeInspector();
    } else if (nodes.length === 1) {
      els.inspectorScroll.innerHTML = render3DSingleInspector(nodes[0]);
    } else {
      els.inspectorScroll.innerHTML = render3DMultiInspector(nodes);
    }
  }

  function layerRow3D(node) {
    const selected = selection3d.includes(node.id);
    const icon = node.type === 'group' ? 'i-group' : PRIMITIVES_3D[node.type].icon;
    const badge = node.type === 'group' ? `<span class="layer-badge">${(node.children || []).length}</span>` : '';
    const color = node.type === 'group' ? 'var(--accent)' : node.color;
    return `
      <div class="layer-row is-3d${selected ? ' is-selected' : ''}${node.visible === false ? ' is-hidden' : ''}" data-3d-layer-id="${escapeAttr(node.id)}" title="${escapeAttr(node.name)}">
        <span class="layer-main">
          <span class="layer-icon" style="color:${escapeAttr(color)}"><svg class="icon"><use href="#${icon}"></use></svg></span>
          <span class="layer-name">${escapeHTML(node.name)}</span>
          ${badge}
        </span>
        <button type="button" class="layer-action${node.visible === false ? ' is-on' : ''}" data-3d-layer-action="visible" title="${node.visible === false ? '显示对象' : '隐藏对象'}" aria-label="${node.visible === false ? '显示对象' : '隐藏对象'}">
          <svg class="icon"><use href="#${node.visible === false ? 'i-eye-off' : 'i-eye'}"></use></svg>
        </button>
        <button type="button" class="layer-action${node.locked ? ' is-locked' : ''}" data-3d-layer-action="locked" title="${node.locked ? '解锁对象' : '锁定对象'}" aria-label="${node.locked ? '解锁对象' : '锁定对象'}">
          <svg class="icon"><use href="#${node.locked ? 'i-lock' : 'i-unlock'}"></use></svg>
        </button>
      </div>`;
  }

  function render3DLayers() {
    if (!doc) return;
    els.layersFoot.textContent = '选择对象编辑 · 双击名称重命名';
    els.layerCount.textContent = String(doc.scene3d.nodes.length);
    if (!doc.scene3d.nodes.length) {
      els.layersList.innerHTML = `
        <div class="layer-empty">
          <svg class="icon"><use href="#i-cube"></use></svg>
          <span>还没有 3D 对象<br>从左侧添加一个体块吧</span>
        </div>`;
      return;
    }
    els.layersList.innerHTML = [...doc.scene3d.nodes].reverse().map((node) => layerRow3D(node)).join('');
  }

  function on3DLayersClick(event) {
    if (mode !== '3d') return;
    const row = event.target.closest('[data-3d-layer-id]');
    if (!row) return;
    commitFocusedInspectorField();
    const id = row.dataset['3dLayerId'];
    const node = findTop3DNode(id);
    if (!node) return;
    const action = event.target.closest('[data-3d-layer-action]');
    if (action) {
      event.stopPropagation();
      runChange(() => {
        if (action.dataset['3dLayerAction'] === 'visible') node.visible = node.visible === false;
        if (action.dataset['3dLayerAction'] === 'locked') node.locked = !node.locked;
      });
      return;
    }
    if (event.detail === 2) {
      event.preventDefault();
      startLayerRename(id);
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      toggleSelection3D(id);
    } else if (event.shiftKey) {
      const anchor = threeSelectionAnchorId && selection3d.includes(threeSelectionAnchorId)
        ? threeSelectionAnchorId
        : selection3d[0];
      if (anchor && anchor !== id) select3DRange(anchor, id);
      else setSelection3D([id]);
    } else {
      setSelection3D([id]);
    }
  }

  function apply3DNumericProperty(node, group, axis, rawValue) {
    const value = finite(rawValue, NaN);
    if (!Number.isFinite(value) || !node || !node[group]) return false;
    if (group === 'scale') {
      node[group][axis] = clamp(value, 0.05, 20);
    } else {
      node[group][axis] = value;
    }
    return true;
  }

  function update3DAppearanceControlsLive(node) {
    update3DNodeAppearance(node);
    const swatch = els.inspectorScroll.querySelector('.swatch');
    if (swatch) swatch.style.setProperty('--swatch', node.color);
    const hex = els.inspectorScroll.querySelector('[data-3d-hex]');
    if (hex) hex.value = toHex6(node.color, '#6467F2');
  }

  function on3DInspectorChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    if (target.matches('[data-3d-range], input[type="color"][data-3d-color], input[type="color"][data-3d-scene-color]')) {
      flushPendingNudge();
      renderAll();
      scheduleSave();
      return;
    }

    if (target.matches('[data-3d-name]')) {
      const node = selected3DNodes()[0];
      if (!node) return;
      const value = target.value.trim() || (node.type === 'group' ? '三维组合' : PRIMITIVES_3D[node.type].label);
      if (value === node.name) return;
      runChange(() => { node.name = value; });
      return;
    }

    if (target.matches('[data-3d-prop]')) {
      const node = selected3DNodes()[0];
      if (!node) return;
      const group = target.dataset['3dProp'];
      const axis = target.dataset.axis;
      runChange(() => {
        apply3DNumericProperty(node, group, axis, target.value);
      });
      return;
    }

    if (target.matches('[data-3d-hex]')) {
      const node = selected3DNodes()[0];
      if (!node || node.type === 'group') return;
      const value = target.value.trim();
      const color = normalizeColor(value.startsWith('#') ? value : `#${value}`, null);
      if (!color || color === 'none') {
        toast('请输入有效的颜色值，例如 #FF7D5E', 'error');
        renderInspector();
        return;
      }
      runChange(() => { node.color = color; });
      return;
    }

    if (target.matches('[data-3d-scene-hex]')) {
      const value = target.value.trim();
      const color = normalizeColor(value.startsWith('#') ? value : `#${value}`, null);
      if (!color || color === 'none') {
        toast('请输入有效的颜色值，例如 #E9EDF4', 'error');
        renderInspector();
        return;
      }
      runChange(() => { doc.scene3d.background = color; });
    }
  }

  function on3DInspectorInput(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.matches('input[type="color"][data-3d-color]')) {
      const node = selected3DNodes()[0];
      if (!node || node.type === 'group') return;
      beginLiveEdit();
      node.color = normalizeColor(target.value, node.color) || node.color;
      update3DAppearanceControlsLive(node);
      return;
    }
    if (target.matches('input[type="color"][data-3d-scene-color]')) {
      beginLiveEdit();
      doc.scene3d.background = normalizeColor(target.value, doc.scene3d.background) || doc.scene3d.background;
      updateThreeBackgroundLive();
      const swatch = target.closest('.swatch');
      if (swatch) swatch.style.setProperty('--swatch', target.value);
      const hex = els.inspectorScroll.querySelector('[data-3d-scene-hex]');
      if (hex) hex.value = target.value.toUpperCase();
      return;
    }
    if (target.matches('[data-3d-range]')) {
      const node = selected3DNodes()[0];
      if (!node || node.type === 'group') return;
      const key = target.dataset['3dRange'];
      if (!['opacity', 'metalness', 'roughness'].includes(key)) return;
      beginLiveEdit();
      node[key] = clamp(finite(target.value, 50) / 100, 0, 1);
      update3DNodeAppearance(node);
      const row = target.closest('.range-row');
      if (row) {
        const value = row.querySelector('.range-value');
        if (value) value.textContent = `${target.value}%`;
      }
      target.style.setProperty('--fill', `${target.value}%`);
    }
  }

  function on3DInspectorClick(event) {
    flushPendingNudge();
    const actionElement = event.target.closest('[data-3d-action]');
    const materialButton = event.target.closest('[data-3d-material]');
    const sceneToggle = event.target.closest('[data-3d-scene-toggle]');
    const backgroundButton = event.target.closest('[data-3d-bg]');
    if (materialButton) {
      apply3DMaterialPreset(materialButton.dataset['3dMaterial']);
      return;
    }
    if (sceneToggle) {
      toggle3DSceneSetting(sceneToggle.dataset['3dSceneToggle']);
      return;
    }
    if (backgroundButton) {
      runChange(() => { doc.scene3d.background = backgroundButton.dataset['3dBg']; });
      return;
    }
    if (!actionElement) return;
    switch (actionElement.dataset['3dAction']) {
      case 'delete': delete3DSelection(); break;
      case 'duplicate': duplicate3DSelection(); break;
      case 'group': group3DSelection(); break;
      case 'ungroup': ungroup3DSelection(); break;
      case 'focus': focus3DSelection(); break;
      case 'fit-view': fit3DView(); break;
      case 'reset-view': reset3DView(); break;
      case 'floor': drop3DSelectionToFloor(); break;
      case 'center': center3DSelection(); break;
      case 'select-all': selectAll3D(); break;
      case 'save-template': saveSelectionAsTemplate(); break;
      case 'merge-template': mergeSelectionAsTemplate(); break;
      case 'load-example': load3DExample(); break;
      case 'open-help': openModal(); break;
      default: break;
    }
  }

  function on3DKeyDown(event) {
    if (threeTransform && threeTransform.dragging) return;
    const key = event.key;
    const lower = key.toLowerCase();
    const modifier = event.ctrlKey || event.metaKey;

    if (key === 'F2' && selection3d.length === 1) {
      event.preventDefault();
      startLayerRename(selection3d[0]);
      return;
    }

    if (key === 'Escape') {
      if (!els.contextMenu.hidden || !els.exportMenu.hidden) {
        closeMenus();
        return;
      }
      if (mcMode) {
        if (mcBatchStart) {
          clearMCBatchStart();
          toast('已取消批量放置起点', 'default', 1800);
          return;
        }
        if (mcBlockType) {
          setMCBlockType(null);
          return;
        }
        if (selection3d.length) {
          selection3d = [];
          refresh3DSelectionUI();
          return;
        }
        setMCMode(false);
        return;
      }
      if (selection3d.length) {
        selection3d = [];
        refresh3DSelectionUI();
      }
      return;
    }
    if (key === '?' || (event.shiftKey && key === '/')) {
      event.preventDefault();
      openModal();
      return;
    }
    if (modifier) {
      if (lower === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (lower === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (lower === 'x') {
        event.preventDefault();
        cutSelection3D();
        return;
      }
      if (lower === 'c') {
        event.preventDefault();
        copySelection3D();
        return;
      }
      if (lower === 'v') {
        event.preventDefault();
        pasteClipboard3D();
        return;
      }
      if (lower === 'd') {
        event.preventDefault();
        duplicate3DSelection();
        return;
      }
      if (lower === 'g') {
        event.preventDefault();
        if (event.shiftKey) ungroup3DSelection();
        else group3DSelection();
        return;
      }
      if (lower === 'a') {
        event.preventDefault();
        selectAll3D();
        return;
      }
      if (lower === 's') {
        event.preventDefault();
        exportJSON();
        return;
      }
      if (lower === 'o') {
        event.preventDefault();
        els.fileInput.click();
        return;
      }
      if (lower === '0') {
        event.preventDefault();
        reset3DView();
        return;
      }
      return;
    }
    if (event.shiftKey && (key === '1' || event.code === 'Digit1' || key === '!')) {
      event.preventDefault();
      fit3DView();
      return;
    }
    if (key === 'Delete' || key === 'Backspace') {
      event.preventDefault();
      if (!mcMode) delete3DSelection();
      return;
    }
    if (mcMode && mcPlacementMode === 'rotate'
      && (lower === 'x' || lower === 'y' || lower === 'z')) {
      event.preventDefault();
      rotateMCPending(lower);
      return;
    }
    if (mcMode && (lower === 'w' || lower === 'e' || lower === 'r')) return;
    if (lower === 'w') {
      event.preventDefault();
      setTransformMode3D('translate');
      return;
    }
    if (lower === 'e') {
      event.preventDefault();
      setTransformMode3D('rotate');
      return;
    }
    if (lower === 'r') {
      event.preventDefault();
      setTransformMode3D('scale');
      return;
    }
    if (lower === 'f') {
      event.preventDefault();
      focus3DSelection();
    }
  }

  /* ------------------------------------------------------------------ *
   * Menus & modal
   * ------------------------------------------------------------------ */

  function setExportMenu(open) {
    const next = open === undefined ? els.exportMenu.hidden : open;
    els.exportMenu.hidden = !next;
    els.exportBtn.setAttribute('aria-expanded', String(next));
  }

  function closeContextMenu() {
    els.contextMenu.hidden = true;
    els.contextMenu.innerHTML = '';
  }

  function setCropMenu(open) {
    if (!els.cropMenu || !els.cropMenuBtn) return;
    const next = open === undefined ? els.cropMenu.hidden : open;
    if (next) {
      setExportMenu(false);
      closeContextMenu();
      els.cropMenu.hidden = false;
      for (const item of els.cropMenu.querySelectorAll('[data-crop-mode]')) {
        item.classList.toggle('is-active', item.dataset.cropMode === activeTool);
      }
      const buttonRect = els.cropMenuBtn.getBoundingClientRect();
      const menuRect = els.cropMenu.getBoundingClientRect();
      const left = Math.min(buttonRect.right + 10, window.innerWidth - menuRect.width - 10);
      const top = Math.min(buttonRect.top, window.innerHeight - menuRect.height - 10);
      els.cropMenu.style.left = `${Math.max(8, left)}px`;
      els.cropMenu.style.top = `${Math.max(8, top)}px`;
      els.cropMenuBtn.setAttribute('aria-expanded', 'true');
    } else {
      els.cropMenu.hidden = true;
      els.cropMenuBtn.setAttribute('aria-expanded', 'false');
    }
  }

  function closeMenus() {
    setExportMenu(false);
    setCropMenu(false);
    closeContextMenu();
  }

  function loadSettings() {
    appSettings = { mcAutoNormalize: false };
    try {
      const raw = window.localStorage.getItem(SETTINGS_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed.mcAutoNormalize === true) appSettings.mcAutoNormalize = true;
    } catch (error) {
      appSettings = { mcAutoNormalize: false };
    }
    updateSettingsUI();
  }

  function saveSettings() {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(appSettings));
    } catch (error) {
      // Restricted storage should not block changing settings for this session.
    }
  }

  function updateSettingsUI() {
    if (!els.settingMcNormalizeToggle) return;
    els.settingMcNormalizeToggle.setAttribute('aria-checked', String(appSettings.mcAutoNormalize));
  }

  function setMcAutoNormalize(value) {
    appSettings.mcAutoNormalize = value === true;
    saveSettings();
    updateSettingsUI();
    toast(
      appSettings.mcAutoNormalize
        ? '已开启：进入 MC 时把独立单体缩放到 1 个方块以内'
        : '已关闭：进入 MC 时保留已有物块的实际尺寸',
      'success',
      2400
    );
  }

  function openSettingsModal() {
    closeMenus();
    hideCustomPopover();
    if (els.shortcutsModal && !els.shortcutsModal.hidden) closeModal();
    if (!els.settingsModal) return;
    updateSettingsUI();
    els.settingsModal.hidden = false;
    if (els.settingsCloseBtn) els.settingsCloseBtn.focus({ preventScroll: true });
  }

  function closeSettingsModal() {
    if (!els.settingsModal || els.settingsModal.hidden) return;
    els.settingsModal.hidden = true;
    const returnTarget = els.settingsBtn && els.settingsBtn.offsetParent ? els.settingsBtn : els.settingsRailBtn;
    if (returnTarget) returnTarget.focus({ preventScroll: true });
  }

  function openModal() {
    closeMenus();
    hideCustomPopover();
    if (els.settingsModal && !els.settingsModal.hidden) closeSettingsModal();
    els.shortcutsModal.hidden = false;
    els.closeShortcuts.focus({ preventScroll: true });
  }

  function closeModal() {
    if (els.shortcutsModal.hidden) return;
    els.shortcutsModal.hidden = true;
    if (els.shortcutsBtn) els.shortcutsBtn.focus({ preventScroll: true });
  }

  function buildContextMenu(clientX, clientY, node) {
    const items = [];
    if (node) {
      if (!selection.includes(node.id)) {
        selection = [node.id];
        renderAll();
      }
      const nodes = selectedNodes();
      const hasGroup = nodes.some((item) => item.type === 'group');
      items.push(
        { action: 'duplicate', label: '复制所选', icon: 'i-copy', shortcut: 'Ctrl D' },
        { action: 'crop-border', label: '裁剪', icon: 'i-crop' },
        ...(nodes.length === 1 ? [{ action: 'rename-layer', label: '重命名', icon: 'i-rename', shortcut: 'F2' }] : []),
        { action: 'group', label: '组合', icon: 'i-group', shortcut: 'Ctrl G', disabled: nodes.length < 2 },
        { action: 'ungroup', label: '取消组合', icon: 'i-ungroup', shortcut: 'Ctrl ⇧ G', disabled: !hasGroup },
        { sep: true },
        { action: 'order-front', label: '置于顶层', icon: 'i-front' },
        { action: 'order-back', label: '置于底层', icon: 'i-back' },
        { sep: true },
        { action: 'delete', label: '删除', icon: 'i-trash', shortcut: 'Del', danger: true }
      );
    } else {
      items.push(
        { action: 'select-all', label: '全选图层', icon: 'i-select', shortcut: 'Ctrl A' },
        { action: 'fit-view', label: '适应画板', icon: 'i-fit', shortcut: 'Shift 1' },
        { sep: true },
        { action: 'load-example', label: '载入示例构图', icon: 'i-shapes' }
      );
    }
    els.contextMenu.innerHTML = items.map((item) => {
      if (item.sep) return '<div class="context-sep"></div>';
      return `<button type="button" class="context-item${item.danger ? ' is-danger' : ''}" data-context="${item.action}"${item.disabled ? ' disabled style="opacity:.4"' : ''}>
        <svg class="icon"><use href="#${item.icon}"></use></svg>
        <span>${item.label}</span>
        ${item.shortcut ? `<span class="shortcut">${item.shortcut}</span>` : ''}
      </button>`;
    }).join('');
    els.contextMenu.hidden = false;
    const rect = els.contextMenu.getBoundingClientRect();
    const left = Math.min(clientX, window.innerWidth - rect.width - 10);
    const top = Math.min(clientY, window.innerHeight - rect.height - 10);
    els.contextMenu.style.left = `${Math.max(8, left)}px`;
    els.contextMenu.style.top = `${Math.max(8, top)}px`;
  }

  /* ------------------------------------------------------------------ *
   * Gesture helpers
   * ------------------------------------------------------------------ */

  function capturePointer(pointerId) {
    try {
      els.canvasSurface.setPointerCapture(pointerId);
    } catch (error) {
      // Pointer capture is best-effort; window-level listeners still drive the gesture.
    }
  }

  function releasePointer(pointerId) {
    try {
      if (els.canvasSurface.hasPointerCapture(pointerId)) {
        els.canvasSurface.releasePointerCapture(pointerId);
      }
    } catch (error) {
      // Ignore.
    }
  }

  function refreshDuringGesture() {
    renderScene();
    updateSelectionOverlay();
    updateLiveInspector();
  }

  function startPan(event) {
    drag = {
      kind: 'pan',
      pointerId: event.pointerId,
      startClient: { x: event.clientX, y: event.clientY },
      startPanX: panX,
      startPanY: panY
    };
    els.canvasSurface.classList.add('is-panning');
    capturePointer(event.pointerId);
  }

  function startMove(event, worldPoint) {
    const movable = selectedNodes().filter((node) => node.visible !== false && !node.locked);
    if (!movable.length) return;
    drag = {
      kind: 'move',
      pointerId: event.pointerId,
      startWorld: worldPoint,
      startClient: { x: event.clientX, y: event.clientY },
      before: captureDocument(),
      beforeSelection: [...selection],
      origins: movable.map((node) => ({ node, matrix: [...node.matrix] })),
      moved: false
    };
    capturePointer(event.pointerId);
  }

  function startMarquee(event, worldPoint, canvasPoint) {
    drag = {
      kind: 'marquee',
      pointerId: event.pointerId,
      startWorld: worldPoint,
      startCanvas: canvasPoint,
      beforeSelection: [...selection],
      additive: event.shiftKey || event.ctrlKey || event.metaKey,
      moved: false,
      marquee: null
    };
    capturePointer(event.pointerId);
  }

  function hideCropMarquee() {
    if (els.cropMarquee) els.cropMarquee.hidden = true;
  }

  function clearSelectionClips() {
    const nodes = selectedNodes().filter((node) => (Array.isArray(node.clips) && node.clips.length) || nodeShapeClips(node).length);
    if (!nodes.length) return;
    runChange(() => {
      for (const node of nodes) {
        node.clips = [];
        node.shapeClips = [];
        node.shapeClip = null;
      }
    });
    toast(`已取消 ${nodes.length} 个图形的裁剪`, 'success', 2000);
  }

  function startCrop(event) {
    const nodes = selectedNodes().filter((node) => node.visible !== false && !node.locked);
    if (!nodes.length) {
      toast('请先选择要裁剪的图形', 'default', 2000);
      setTool('select');
      return;
    }
    const startClient = { x: event.clientX, y: event.clientY };
    drag = {
      kind: 'crop',
      pointerId: event.pointerId,
      startWorld: clientToWorld(event),
      startClient,
      before: captureDocument(),
      beforeSelection: [...selection],
      moved: false
    };
    if (els.cropMarquee) {
      els.cropMarquee.hidden = false;
      els.cropMarquee.style.left = `${startClient.x}px`;
      els.cropMarquee.style.top = `${startClient.y}px`;
      els.cropMarquee.style.width = '0px';
      els.cropMarquee.style.height = '0px';
    }
    capturePointer(event.pointerId);
  }

  function applyCrop(event) {
    if (!drag || drag.kind !== 'crop' || !els.cropMarquee) return;
    const rect = els.canvasSurface.getBoundingClientRect();
    const x = Math.min(drag.startClient.x, event.clientX) - rect.left;
    const y = Math.min(drag.startClient.y, event.clientY) - rect.top;
    const width = Math.abs(event.clientX - drag.startClient.x);
    const height = Math.abs(event.clientY - drag.startClient.y);
    drag.moved = drag.moved || width > 3 || height > 3;
    els.cropMarquee.style.left = `${x}px`;
    els.cropMarquee.style.top = `${y}px`;
    els.cropMarquee.style.width = `${width}px`;
    els.cropMarquee.style.height = `${height}px`;
  }

  function finishCrop(event) {
    if (!drag || drag.kind !== 'crop') return false;
    const endWorld = clientToWorld(event);
    const worldRect = {
      minX: Math.min(drag.startWorld.x, endWorld.x),
      minY: Math.min(drag.startWorld.y, endWorld.y),
      maxX: Math.max(drag.startWorld.x, endWorld.x),
      maxY: Math.max(drag.startWorld.y, endWorld.y),
      width: Math.abs(endWorld.x - drag.startWorld.x),
      height: Math.abs(endWorld.y - drag.startWorld.y)
    };
    hideCropMarquee();
    if (worldRect.width < 4 || worldRect.height < 4) {
      toast('请拖出要保留的裁剪区域', 'default', 1800);
      return false;
    }
    let cropped = 0;
    for (const node of selectedNodes()) {
      if (node.visible === false || node.locked) continue;
      const bounds = nodeWorldBounds(node);
      const visibleRect = intersectBounds(bounds, worldRect);
      if (visibleRect.width < 0.5 || visibleRect.height < 0.5) continue;
      const inverse = invertMatrix(node.matrix);
      const points = [
        { x: visibleRect.minX, y: visibleRect.minY },
        { x: visibleRect.maxX, y: visibleRect.minY },
        { x: visibleRect.maxX, y: visibleRect.maxY },
        { x: visibleRect.minX, y: visibleRect.maxY }
      ].map((point) => applyMatrix(inverse, point));
      node.clips = sanitizeClipPolygons([...(Array.isArray(node.clips) ? node.clips : []), points]);
      cropped += 1;
    }
    if (!cropped) {
      toast('裁剪区域与所选图形没有交集', 'default', 2200);
      return false;
    }
    activeTool = 'select';
    updateToolUI();
    toast(`已裁剪 ${cropped} 个图形`, 'success', 2000);
    return true;
  }

  function applyCropByShapeAt(event, inverted = false) {
    const targets = selectedNodes().filter((node) => node.visible !== false && !node.locked);
    if (!targets.length) {
      toast('请先选择要裁剪的图形', 'default', 2000);
      setTool('select');
      return;
    }
    const element = event.target.closest('[data-node-id]');
    if (!element) {
      toast(inverted ? '请点击一个图形作为要裁去的范围' : '请点击一个图形作为保留范围', 'default', 2000);
      return;
    }
    const mask = findTopNode(element.dataset.nodeId);
    if (!mask) return;
    if (mask.locked) {
      toast('作为裁剪范围的图形已锁定，请先解锁', 'default', 2200);
      return;
    }
    if (targets.some((node) => node.id === mask.id)) {
      toast('请点击另一个图形作为裁剪范围', 'default', 2200);
      return;
    }
    const before = captureDocument();
    const beforeSelection = [...selection];
    for (const target of targets) {
      target.shapeClips = [...nodeShapeClips(target), {
        node: deepClone(mask),
        matrix: multiply(invertMatrix(target.matrix), mask.matrix),
        inverted
      }];
      target.shapeClip = null;
    }
    doc.nodes = doc.nodes.filter((node) => node.id !== mask.id);
    selection = targets.map((node) => node.id);
    activeTool = 'select';
    updateToolUI();
    commitGesture(before, beforeSelection);
    renderAll();
    scheduleSave();
    toast(`已${inverted ? '反向' : '按图形'}裁剪 ${targets.length} 个图形`, 'success', 2200);
  }

  function renderBorderCropFrame() {
    if (!borderCrop || !els.borderCropFrame) return;
    const topLeft = worldToScreen({ x: borderCrop.bounds.minX, y: borderCrop.bounds.minY });
    const bottomRight = worldToScreen({ x: borderCrop.bounds.maxX, y: borderCrop.bounds.maxY });
    els.borderCropFrame.style.left = `${topLeft.x}px`;
    els.borderCropFrame.style.top = `${topLeft.y}px`;
    els.borderCropFrame.style.width = `${Math.max(0, bottomRight.x - topLeft.x)}px`;
    els.borderCropFrame.style.height = `${Math.max(0, bottomRight.y - topLeft.y)}px`;
  }

  function closeBorderCropOverlay() {
    if (els.borderCropOverlay) els.borderCropOverlay.hidden = true;
    els.canvasSurface.classList.remove('is-border-cropping');
  }

  function startBorderCrop() {
    const nodes = selectedNodes().filter((node) => node.visible !== false && !node.locked);
    if (!nodes.length) {
      toast('请先选择要裁剪的图形', 'default', 2000);
      return;
    }
    if (borderCrop) cancelBorderCrop();
    const bounds = selectionWorldBounds(nodes);
    if (bounds.width < 1 || bounds.height < 1) {
      toast('当前选区太小，无法裁剪', 'default', 2000);
      return;
    }
    borderCrop = {
      initial: { ...bounds },
      bounds: { ...bounds },
      before: captureDocument(),
      beforeSelection: [...selection],
      nodeIds: nodes.map((node) => node.id)
    };
    activeTool = 'select';
    updateToolUI();
    if (els.borderCropOverlay) els.borderCropOverlay.hidden = false;
    els.canvasSurface.classList.add('is-border-cropping');
    renderBorderCropFrame();
    updateSelectionOverlay();
    toast('拖动外框手柄向内裁剪，完成后点击「应用裁剪」', 'default', 2600);
  }

  function startBorderCropHandle(event, handle) {
    if (!borderCrop) return;
    drag = {
      kind: 'border-crop',
      pointerId: event.pointerId,
      handle,
      startWorld: clientToWorld(event),
      initial: { ...borderCrop.initial },
      startBounds: { ...borderCrop.bounds }
    };
    capturePointer(event.pointerId);
  }

  function applyBorderCropDrag(event) {
    if (!drag || drag.kind !== 'border-crop' || !borderCrop) return;
    const world = clientToWorld(event);
    const initial = drag.initial;
    const start = drag.startBounds;
    const minSize = 4;
    let minX = start.minX;
    let minY = start.minY;
    let maxX = start.maxX;
    let maxY = start.maxY;
    const handle = drag.handle;
    if (handle.includes('w')) minX = clamp(world.x, initial.minX, start.maxX - minSize);
    if (handle.includes('e')) maxX = clamp(world.x, start.minX + minSize, initial.maxX);
    if (handle.includes('n')) minY = clamp(world.y, initial.minY, start.maxY - minSize);
    if (handle.includes('s')) maxY = clamp(world.y, start.minY + minSize, initial.maxY);
    borderCrop.bounds = { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
    renderBorderCropFrame();
  }

  function applyBorderCrop() {
    if (!borderCrop) return;
    const crop = borderCrop;
    let cropped = 0;
    for (const id of crop.nodeIds) {
      const node = findTopNode(id);
      if (!node || node.visible === false || node.locked) continue;
      const visibleRect = intersectBounds(nodeWorldBounds(node), crop.bounds);
      if (visibleRect.width < 0.5 || visibleRect.height < 0.5) continue;
      const inverse = invertMatrix(node.matrix);
      const points = [
        { x: visibleRect.minX, y: visibleRect.minY },
        { x: visibleRect.maxX, y: visibleRect.minY },
        { x: visibleRect.maxX, y: visibleRect.maxY },
        { x: visibleRect.minX, y: visibleRect.maxY }
      ].map((point) => applyMatrix(inverse, point));
      node.clips = sanitizeClipPolygons([...(Array.isArray(node.clips) ? node.clips : []), points]);
      cropped += 1;
    }
    borderCrop = null;
    closeBorderCropOverlay();
    activeTool = 'select';
    updateToolUI();
    if (!cropped) {
      updateSelectionOverlay();
      toast('当前边框范围内没有可保留的内容', 'default', 2200);
      return;
    }
    commitGesture(crop.before, crop.beforeSelection);
    renderAll();
    scheduleSave();
    toast(`已裁剪 ${cropped} 个图形`, 'success', 2000);
  }

  function cancelBorderCrop() {
    if (!borderCrop) return;
    borderCrop = null;
    closeBorderCropOverlay();
    activeTool = 'select';
    updateToolUI();
    updateSelectionOverlay();
  }

  function startDraw(event) {
    if (!SHAPE_TYPES.includes(activeTool)) return;
    const type = activeTool;
    const world = clientToWorld(event);
    const before = captureDocument();
    const beforeSelection = [...selection];
    const node = createShapeNode(type, {
      width: 1,
      height: 1,
      x: world.x,
      y: world.y,
      fill: nextPaletteColor()
    });
    doc.nodes.push(node);
    selection = [node.id];
    drag = {
      kind: 'draw',
      pointerId: event.pointerId,
      startWorld: world,
      startClient: { x: event.clientX, y: event.clientY },
      node,
      before,
      beforeSelection,
      moved: false
    };
    renderAll();
    capturePointer(event.pointerId);
  }

  function startResize(event, direction) {
    const nodes = selectedNodes().filter((node) => node.visible !== false && !node.locked);
    if (!nodes.length) return;
    const before = captureDocument();
    const beforeSelection = [...selection];
    const base = {
      kind: 'resize',
      direction,
      pointerId: event.pointerId,
      before,
      beforeSelection,
      moved: false,
      startClient: { x: event.clientX, y: event.clientY }
    };
    if (nodes.length === 1) {
      const node = nodes[0];
      const bounds = localBounds(node);
      const handleLocal = handlePoint(bounds, direction);
      const opposite = oppositePoint(bounds, direction);
      base.single = true;
      base.node = node;
      base.matrix = [...node.matrix];
      base.inverse = invertMatrix(node.matrix);
      base.bounds = bounds;
      base.handleLocal = handleLocal;
      base.anchorLocal = opposite;
      base.centerLocal = {
        x: (bounds.minX + bounds.maxX) / 2,
        y: (bounds.minY + bounds.maxY) / 2
      };
    } else {
      const worldBounds = selectionWorldBounds(nodes);
      base.single = false;
      base.frame = worldBounds;
      base.handleWorld = handlePoint(worldBounds, direction);
      base.anchorWorld = oppositePoint(worldBounds, direction);
      base.centerWorld = {
        x: (worldBounds.minX + worldBounds.maxX) / 2,
        y: (worldBounds.minY + worldBounds.maxY) / 2
      };
      base.origins = nodes.map((node) => ({ node, matrix: [...node.matrix] }));
    }
    drag = base;
    capturePointer(event.pointerId);
  }

  function handlePoint(bounds, direction) {
    const midX = (bounds.minX + bounds.maxX) / 2;
    const midY = (bounds.minY + bounds.maxY) / 2;
    const points = {
      nw: { x: bounds.minX, y: bounds.minY },
      n: { x: midX, y: bounds.minY },
      ne: { x: bounds.maxX, y: bounds.minY },
      e: { x: bounds.maxX, y: midY },
      se: { x: bounds.maxX, y: bounds.maxY },
      s: { x: midX, y: bounds.maxY },
      sw: { x: bounds.minX, y: bounds.maxY },
      w: { x: bounds.minX, y: midY }
    };
    return points[direction] || points.se;
  }

  function oppositePoint(bounds, direction) {
    const opposite = { nw: 'se', n: 's', ne: 'sw', e: 'w', se: 'nw', s: 'n', sw: 'ne', w: 'e' };
    return handlePoint(bounds, opposite[direction] || 'nw');
  }

  function startRotate(event) {
    const nodes = selectedNodes().filter((node) => node.visible !== false && !node.locked);
    if (!nodes.length) return;
    const frame = currentSelectionFrame();
    if (!frame) return;
    const world = clientToWorld(event);
    drag = {
      kind: 'rotate',
      pointerId: event.pointerId,
      before: captureDocument(),
      beforeSelection: [...selection],
      pivot: frame.centerWorld,
      startAngle: Math.atan2(world.y - frame.centerWorld.y, world.x - frame.centerWorld.x),
      baseRotation: (Math.atan2(nodes[0].matrix[1], nodes[0].matrix[0]) * 180) / Math.PI,
      single: nodes.length === 1,
      startClient: { x: event.clientX, y: event.clientY },
      origins: nodes.map((node) => ({ node, matrix: [...node.matrix] })),
      moved: false
    };
    capturePointer(event.pointerId);
  }

  function applyMove(event, world) {
    let dx = world.x - drag.startWorld.x;
    let dy = world.y - drag.startWorld.y;
    if (event.shiftKey) {
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    const distance = Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y);
    if (!drag.moved && distance > 2) drag.moved = true;
    if (!drag.moved) return;
    for (const origin of drag.origins) {
      origin.node.matrix = [...origin.matrix];
      origin.node.matrix[4] += dx;
      origin.node.matrix[5] += dy;
    }
    refreshDuringGesture();
    const info = selectedNodes().length === 1 ? nodeDisplayInfo(selectedNodes()[0]) : null;
    if (info) showSizeBadge(event.clientX, event.clientY, `${Math.round(info.width)} × ${Math.round(info.height)}`);
  }

  function applyDraw(event, world) {
    let dx = world.x - drag.startWorld.x;
    let dy = world.y - drag.startWorld.y;
    if (event.shiftKey) {
      const side = Math.max(Math.abs(dx), Math.abs(dy));
      dx = (dx < 0 ? -1 : 1) * side;
      dy = (dy < 0 ? -1 : 1) * side;
    }
    let x1;
    let x2;
    let y1;
    let y2;
    if (event.altKey) {
      x1 = drag.startWorld.x - Math.abs(dx);
      x2 = drag.startWorld.x + Math.abs(dx);
      y1 = drag.startWorld.y - Math.abs(dy);
      y2 = drag.startWorld.y + Math.abs(dy);
    } else {
      x1 = Math.min(drag.startWorld.x, drag.startWorld.x + dx);
      x2 = Math.max(drag.startWorld.x, drag.startWorld.x + dx);
      y1 = Math.min(drag.startWorld.y, drag.startWorld.y + dy);
      y2 = Math.max(drag.startWorld.y, drag.startWorld.y + dy);
    }
    const width = Math.max(1, Math.abs(x2 - x1));
    const height = Math.max(1, Math.abs(y2 - y1));
    const node = drag.node;
    node.w = width;
    node.h = height;
    node.matrix = translation((x1 + x2) / 2, (y1 + y2) / 2);
    const screenDistance = Math.hypot(
      event.clientX - drag.startClient.x,
      event.clientY - drag.startClient.y
    );
    drag.moved = screenDistance > 2;
    refreshDuringGesture();
    if (drag.moved) showSizeBadge(event.clientX, event.clientY, `${Math.round(width)} × ${Math.round(height)}`);
  }

  function applyResize(event, world) {
    if (!drag) return;
    const direction = drag.direction;
    const activeX = direction.includes('e') || direction.includes('w');
    const activeY = direction.includes('n') || direction.includes('s');
    const alt = event.altKey;
    let anchor;
    let handle;
    let pointer;
    let pointerWorld = world;

    if (drag.single) {
      const node = drag.node;
      const local = applyMatrix(drag.inverse, world);
      anchor = alt ? drag.centerLocal : drag.anchorLocal;
      handle = drag.handleLocal;
      pointer = local;
      let sx = 1;
      let sy = 1;
      if (activeX) {
        const denominator = handle.x - anchor.x;
        sx = Math.abs(denominator) < 1e-6 ? 1 : (pointer.x - anchor.x) / denominator;
      }
      if (activeY) {
        const denominator = handle.y - anchor.y;
        sy = Math.abs(denominator) < 1e-6 ? 1 : (pointer.y - anchor.y) / denominator;
      }
      if (event.shiftKey && activeX && activeY) {
        const dx = handle.x - anchor.x;
        const dy = handle.y - anchor.y;
        const vx = pointer.x - anchor.x;
        const vy = pointer.y - anchor.y;
        const denominator = dx * dx + dy * dy;
        let factor = denominator < 1e-9 ? 1 : (vx * dx + vy * dy) / denominator;
        factor = clamp(factor, 0.03, 1000);
        sx = factor;
        sy = factor;
      }
      sx = clamp(sx, 0.03, 1000);
      sy = clamp(sy, 0.03, 1000);
      if (Math.abs(sx - 1) > 1e-4 || Math.abs(sy - 1) > 1e-4) drag.moved = true;
      if (!drag.moved) return;
      const localTransform = multiply(
        multiply(translation(anchor.x, anchor.y), scaling(sx, sy)),
        translation(-anchor.x, -anchor.y)
      );
      node.matrix = multiply(drag.matrix, localTransform);
    } else {
      anchor = alt ? drag.centerWorld : drag.anchorWorld;
      handle = drag.handleWorld;
      let sx = 1;
      let sy = 1;
      if (activeX) {
        const denominator = handle.x - anchor.x;
        sx = Math.abs(denominator) < 1e-6 ? 1 : (pointerWorld.x - anchor.x) / denominator;
      }
      if (activeY) {
        const denominator = handle.y - anchor.y;
        sy = Math.abs(denominator) < 1e-6 ? 1 : (pointerWorld.y - anchor.y) / denominator;
      }
      if (event.shiftKey && activeX && activeY) {
        const dx = handle.x - anchor.x;
        const dy = handle.y - anchor.y;
        const vx = pointerWorld.x - anchor.x;
        const vy = pointerWorld.y - anchor.y;
        const denominator = dx * dx + dy * dy;
        let factor = denominator < 1e-9 ? 1 : (vx * dx + vy * dy) / denominator;
        factor = clamp(factor, 0.03, 1000);
        sx = factor;
        sy = factor;
      }
      sx = clamp(sx, 0.03, 1000);
      sy = clamp(sy, 0.03, 1000);
      if (Math.abs(sx - 1) > 1e-4 || Math.abs(sy - 1) > 1e-4) drag.moved = true;
      if (!drag.moved) return;
      const transform = multiply(
        multiply(translation(anchor.x, anchor.y), scaling(sx, sy)),
        translation(-anchor.x, -anchor.y)
      );
      for (const origin of drag.origins) {
        origin.node.matrix = multiply(transform, origin.matrix);
      }
    }
    refreshDuringGesture();
    if (drag.single) {
      const info = nodeDisplayInfo(drag.node);
      showSizeBadge(event.clientX, event.clientY, `${Math.round(info.width)} × ${Math.round(info.height)}`);
    } else {
      const bounds = selectionWorldBounds(selectedNodes());
      showSizeBadge(event.clientX, event.clientY, `${Math.round(bounds.width)} × ${Math.round(bounds.height)}`);
    }
  }

  function applyRotate(event, world) {
    if (!drag) return;
    const angle = Math.atan2(world.y - drag.pivot.y, world.x - drag.pivot.x);
    let delta = angle - drag.startAngle;
    if (event.shiftKey) {
      const step = Math.PI / 12;
      if (drag.single) {
        const target = drag.baseRotation + (delta * 180) / Math.PI;
        const snapped = Math.round(target / 15) * 15;
        delta = ((snapped - drag.baseRotation) * Math.PI) / 180;
      } else {
        delta = Math.round(delta / step) * step;
      }
    }
    if (Math.abs(delta) < 0.0005) return;
    drag.moved = true;
    const transform = multiply(
      multiply(translation(drag.pivot.x, drag.pivot.y), rotation((delta * 180) / Math.PI)),
      translation(-drag.pivot.x, -drag.pivot.y)
    );
    for (const origin of drag.origins) {
      origin.node.matrix = multiply(transform, origin.matrix);
    }
    refreshDuringGesture();
    let degrees = (delta * 180) / Math.PI;
    while (degrees > 180) degrees -= 360;
    while (degrees < -180) degrees += 360;
    showAngleBadge(event.clientX, event.clientY, `${degrees >= 0 ? '+' : ''}${Math.round(degrees)}°`);
  }

  function applyMarquee(event) {
    if (!drag) return;
    const current = clientToCanvas(event);
    const dx = current.x - drag.startCanvas.x;
    const dy = current.y - drag.startCanvas.y;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;
    drag.marquee = {
      x: Math.min(drag.startCanvas.x, current.x),
      y: Math.min(drag.startCanvas.y, current.y),
      width: Math.abs(dx),
      height: Math.abs(dy)
    };
    updateSelectionOverlay();
  }

  function onPointerMove(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (drag.kind === 'pan') {
      panX = drag.startPanX + (event.clientX - drag.startClient.x);
      panY = drag.startPanY + (event.clientY - drag.startClient.y);
      applyViewport();
      return;
    }
    const world = clientToWorld(event);
    if (drag.kind === 'move') {
      event.preventDefault();
      applyMove(event, world);
    } else if (drag.kind === 'crop') {
      event.preventDefault();
      applyCrop(event);
    } else if (drag.kind === 'draw') {
      event.preventDefault();
      applyDraw(event, world);
    } else if (drag.kind === 'resize') {
      event.preventDefault();
      applyResize(event, world);
    } else if (drag.kind === 'rotate') {
      event.preventDefault();
      applyRotate(event, world);
    } else if (drag.kind === 'marquee') {
      event.preventDefault();
      applyMarquee(event);
    } else if (drag.kind === 'border-crop') {
      event.preventDefault();
      applyBorderCropDrag(event);
    }
  }

  function finishDrawnShape(drawState) {
    const node = drawState.node;
    if (node.w < 4 || node.h < 4) {
      const size = defaultSizeFor(node.type);
      node.w = size.width;
      node.h = size.height;
      node.matrix = translation(drawState.startWorld.x, drawState.startWorld.y);
    }
    // Keep the active drawing tool so the user can create shapes continuously.
  }

  function finishMarquee(drawState) {
    if (!drawState.moved || !drawState.marquee) {
      selection = drawState.additive ? drawState.beforeSelection : [];
      return;
    }
    const startWorld = screenToWorld({ x: drawState.marquee.x, y: drawState.marquee.y });
    const endWorld = screenToWorld({
      x: drawState.marquee.x + drawState.marquee.width,
      y: drawState.marquee.y + drawState.marquee.height
    });
    const rect = {
      minX: Math.min(startWorld.x, endWorld.x),
      minY: Math.min(startWorld.y, endWorld.y),
      maxX: Math.max(startWorld.x, endWorld.x),
      maxY: Math.max(startWorld.y, endWorld.y)
    };
    const hits = [];
    for (const node of doc.nodes) {
      if (!node.visible || node.locked) continue;
      const bounds = nodeWorldBounds(node);
      const intersects = bounds.maxX >= rect.minX && bounds.minX <= rect.maxX
        && bounds.maxY >= rect.minY && bounds.minY <= rect.maxY;
      if (intersects) hits.push(node.id);
    }
    selection = drawState.additive
      ? [...new Set([...drawState.beforeSelection, ...hits])]
      : hits;
  }

  function onPointerUp(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const current = drag;
    hideSizeBadge();
    hideAngleBadge();
    els.canvasSurface.classList.remove('is-panning');
    if (current.kind === 'pan') {
      drag = null;
      releasePointer(event.pointerId);
      updateChrome();
      return;
    }
    if (current.kind === 'crop') {
      const applied = finishCrop(event);
      drag = null;
      releasePointer(event.pointerId);
      if (applied) commitGesture(current.before, current.beforeSelection);
      renderAll();
      if (applied) scheduleSave();
      return;
    }
    if (current.kind === 'border-crop') {
      drag = null;
      releasePointer(event.pointerId);
      renderBorderCropFrame();
      return;
    }
    if (current.kind === 'marquee') {
      finishMarquee(current);
      drag = null;
      releasePointer(event.pointerId);
      renderAll();
      return;
    }
    if (current.kind === 'draw') {
      finishDrawnShape(current);
      const changed = commitGesture(current.before, current.beforeSelection);
      drag = null;
      releasePointer(event.pointerId);
      if (changed) scheduleSave();
      renderAll();
      return;
    }
    const changed = current.moved && commitGesture(current.before, current.beforeSelection);
    drag = null;
    releasePointer(event.pointerId);
    renderAll();
    if (changed) scheduleSave();
  }

  function cancelActiveGesture() {
    if (!drag) return false;
    if (drag.kind === 'pan') {
      els.canvasSurface.classList.remove('is-panning');
      drag = null;
      return true;
    }
    if (drag.kind === 'marquee') {
      drag = null;
      updateSelectionOverlay();
      return true;
    }
    if (drag.kind === 'crop') {
      hideCropMarquee();
      drag = null;
      activeTool = 'select';
      updateToolUI();
      updateSelectionOverlay();
      return true;
    }
    if (drag.kind === 'border-crop') {
      drag = null;
      renderBorderCropFrame();
      return true;
    }
    if (drag.before) {
      doc = JSON.parse(drag.before);
      selection = sanitizeSelection(drag.beforeSelection || []);
    }
    drag = null;
    hideSizeBadge();
    hideAngleBadge();
    activeTool = 'select';
    updateToolUI();
    renderAll();
    return true;
  }

  function commitFocusedInspectorField() {
    const active = document.activeElement;
    if (!active || active === document.body) return;
    if (active === els.docName || els.inspectorScroll.contains(active)) {
      if (typeof active.blur === 'function') active.blur();
    }
  }

  function onCanvasPointerDown(event) {
    if (mode === '3d') return;
    if (event.button === 2) return;
    if (els.settingsModal && !els.settingsModal.hidden) return;
    if (!els.shortcutsModal.hidden) return;
    if (event.target.closest('.canvas-floating, .empty-card, .artboard-badge')) return;
    if (event.target.closest('button') && !event.target.closest('[data-handle]')) return;
    if (borderCrop) {
      const cropHandle = event.target.closest('[data-border-crop-handle]');
      if (cropHandle) {
        event.preventDefault();
        startBorderCropHandle(event, cropHandle.dataset.borderCropHandle);
      }
      return;
    }
    commitFocusedInspectorField();
    flushPendingNudge();
    closeMenus();
    if (document.activeElement && typeof document.activeElement.blur === 'function'
      && document.activeElement !== document.body
      && els.canvasSurface.contains(document.activeElement)) {
      document.activeElement.blur();
    }

    if (event.button === 1 || spaceDown) {
      event.preventDefault();
      startPan(event);
      return;
    }

    if (activeTool === 'crop-shape' || activeTool === 'crop-shape-inverse') {
      event.preventDefault();
      applyCropByShapeAt(event, activeTool === 'crop-shape-inverse');
      return;
    }

    if (activeTool === 'crop') {
      event.preventDefault();
      startCrop(event);
      return;
    }

    if (activeTool !== 'select') {
      event.preventDefault();
      startDraw(event);
      return;
    }

    const handleElement = event.target.closest('[data-handle]');
    if (handleElement) {
      event.preventDefault();
      if (handleElement.dataset.handle === 'rotate') startRotate(event);
      else startResize(event, handleElement.dataset.handle);
      return;
    }

    const shapeElement = event.target.closest('[data-node-id]');
    if (shapeElement) {
      event.preventDefault();
      const node = findTopNode(shapeElement.dataset.nodeId);
      if (!node) return;
      if (node.locked) {
        toast('该图层已锁定，先在图层列表中解锁', 'default', 2200);
        return;
      }
      if (event.shiftKey || event.ctrlKey || event.metaKey) {
        if (selection.includes(node.id)) {
          selection = selection.filter((id) => id !== node.id);
          renderAll();
          return;
        }
        selection = [...selection, node.id];
      } else if (!selection.includes(node.id)) {
        selection = [node.id];
      }
      renderAll();
      startMove(event, clientToWorld(event));
      return;
    }

    if (!event.shiftKey && !event.ctrlKey && !event.metaKey && selection.length) {
      selection = [];
      renderAll();
    }
    startMarquee(event, clientToWorld(event), clientToCanvas(event));
  }

  /* ------------------------------------------------------------------ *
   * Wheel, keyboard, and pointer wiring
   * ------------------------------------------------------------------ */

  function onWheel(event) {
    if (mode === '3d') return;
    if (els.settingsModal && !els.settingsModal.hidden) return;
    if (!els.shortcutsModal.hidden) return;
    if (event.target.closest('.canvas-floating')) return;
    event.preventDefault();
    let delta = event.deltaY;
    if (event.deltaMode === 1) delta *= 16;
    if (event.deltaMode === 2) delta *= 100;
    delta = clamp(delta, -260, 260);
    const factor = Math.exp(-delta * 0.0018);
    zoomAround(zoom * factor, event.clientX, event.clientY);
  }

  function nudgeSelection(dx, dy) {
    const nodes = selectedNodes().filter((node) => !node.locked && node.visible !== false);
    if (!nodes.length) return;
    if (!pendingNudge) {
      pendingNudge = {
        before: captureDocument(),
        selection: [...selection],
        selection3d: [...selection3d]
      };
    }
    for (const node of nodes) {
      node.matrix[4] += dx;
      node.matrix[5] += dy;
    }
    refreshDuringGesture();
    if (nudgeTimer) window.clearTimeout(nudgeTimer);
    nudgeTimer = window.setTimeout(flushPendingNudge, 480);
  }

  function onKeyDown(event) {
    if (event.key === 'Shift') {
      shiftDown = true;
      updateThreeTranslationSnap();
    }
    if (els.templateGroupsModal && !els.templateGroupsModal.hidden) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeTemplateGroupsModal();
      }
      return;
    }
    if (els.templateModal && !els.templateModal.hidden) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeTemplateModal();
      }
      return;
    }
    if (els.settingsModal && !els.settingsModal.hidden) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeSettingsModal();
      }
      return;
    }
    if (!els.shortcutsModal.hidden) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeModal();
      }
      return;
    }
    if (els.customPopover && !els.customPopover.hidden && event.key === 'Escape') {
      event.preventDefault();
      hideCustomPopover();
      return;
    }
    if (isTypingTarget(event.target)) return;
    if (mode === '3d') {
      on3DKeyDown(event);
      return;
    }

    const modifier = event.ctrlKey || event.metaKey;
    const key = event.key;
    const lower = key.toLowerCase();

    if (key === 'Escape') {
      if (!els.contextMenu.hidden || !els.exportMenu.hidden || (els.cropMenu && !els.cropMenu.hidden)) {
        closeMenus();
        return;
      }
      if (borderCrop) {
        if (drag) cancelActiveGesture();
        cancelBorderCrop();
        return;
      }
      if (cancelActiveGesture()) return;
      if (activeTool === 'crop' || activeTool === 'crop-shape' || activeTool === 'crop-shape-inverse') {
        activeTool = 'select';
        updateToolUI();
        updateSelectionOverlay();
        return;
      }
      if (SHAPE_TYPES.includes(activeTool)) {
        setTool('select');
        return;
      }
      if (selection.length) {
        selection = [];
        renderAll();
      } else if (activeTool !== 'select') {
        setTool('select');
      }
      return;
    }

    if (key === ' ' || event.code === 'Space') {
      event.preventDefault();
      if (!spaceDown) {
        spaceDown = true;
        els.canvasSurface.classList.add('is-space');
      }
      return;
    }

    if (key === '?' || (event.shiftKey && key === '/')) {
      event.preventDefault();
      openModal();
      return;
    }

    if (modifier) {
      if (lower === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (lower === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (lower === 'x') {
        event.preventDefault();
        cutSelection2D();
        return;
      }
      if (lower === 'c') {
        event.preventDefault();
        copySelection2D();
        return;
      }
      if (lower === 'v') {
        event.preventDefault();
        pasteClipboard2D();
        return;
      }
      if (lower === 'd') {
        event.preventDefault();
        duplicateSelection();
        return;
      }
      if (lower === 'g') {
        event.preventDefault();
        if (event.shiftKey) ungroupSelection();
        else groupSelection();
        return;
      }
      if (lower === 'a') {
        event.preventDefault();
        selectAll();
        return;
      }
      if (lower === 's') {
        event.preventDefault();
        exportJSON();
        return;
      }
      if (lower === 'o') {
        event.preventDefault();
        els.fileInput.click();
        return;
      }
      if (lower === '0') {
        event.preventDefault();
        setZoomAtCenter(1);
        return;
      }
      if (lower === '=' || lower === '+') {
        event.preventDefault();
        setZoomAtCenter(zoom * 1.2);
        return;
      }
      if (lower === '-') {
        event.preventDefault();
        setZoomAtCenter(zoom / 1.2);
        return;
      }
      return;
    }

    if (event.shiftKey && (key === '1' || event.code === 'Digit1' || key === '!')) {
      event.preventDefault();
      fitView();
      return;
    }

    if (key === 'F2' && selection.length === 1) {
      event.preventDefault();
      startLayerRename(selection[0]);
      return;
    }
    if (lower === 'v') { setTool('select'); return; }
    if (lower === 'r') { setTool('rect'); return; }
    if (lower === 'o') { setTool('ellipse'); return; }
    if (lower === 't') { setTool('triangle'); return; }
    if (lower === 's') { setTool('star'); return; }
    if (lower === 'p') { setTool('polygon'); return; }
    if (lower === 'c') { setTool('crop'); return; }
    if (key === 'Delete' || key === 'Backspace') {
      event.preventDefault();
      deleteSelection();
      return;
    }
    if (key.startsWith('Arrow')) {
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      if (key === 'ArrowLeft') nudgeSelection(-step, 0);
      else if (key === 'ArrowRight') nudgeSelection(step, 0);
      else if (key === 'ArrowUp') nudgeSelection(0, -step);
      else if (key === 'ArrowDown') nudgeSelection(0, step);
      return;
    }
    if (key === '[') { event.preventDefault(); orderSelection('back'); return; }
    if (key === ']') { event.preventDefault(); orderSelection('front'); return; }
  }

  function onKeyUp(event) {
    if (event.key === 'Shift') {
      shiftDown = false;
      updateThreeTranslationSnap();
    }
    if (event.key === ' ' || event.code === 'Space') {
      spaceDown = false;
      els.canvasSurface.classList.remove('is-space');
    }
  }

  function onWindowBlur() {
    spaceDown = false;
    if (shiftDown) {
      shiftDown = false;
      updateThreeTranslationSnap();
    }
    threePointerDown = null;
    els.canvasSurface.classList.remove('is-space');
    if (drag) cancelActiveGesture();
  }

  /* ------------------------------------------------------------------ *
   * Inspector & layers event handling
   * ------------------------------------------------------------------ */

  function beginLiveEdit() {
    if (!pendingNudge) {
      pendingNudge = {
        before: captureDocument(),
        selection: [...selection],
        selection3d: [...selection3d]
      };
    }
  }

  function finishLiveEdit() {
    if (!pendingNudge) return;
    const entry = pendingNudge;
    pendingNudge = null;
    if (entry.before !== captureDocument()) {
      pushPast(entry.before, entry.selection, entry.selection3d || []);
      scheduleSave();
    }
  }

  function updateFillOrStroke(node, key, value) {
    const color = normalizeColor(value, key === 'fill' ? '#5558E6' : '#1C1E27');
    if (!color) return;
    node[key] = color;
    if (key === 'stroke' && color !== 'none' && node.strokeWidth === 0) {
      node.strokeWidth = 2;
    }
    if (key === 'fill' && color === 'none' && node.strokeWidth === 0 && node.stroke === 'none') {
      node.stroke = '#1C1E27';
      node.strokeWidth = 1.5;
    }
  }

  function applyNumericProperty(prop, rawValue) {
    const nodes = selectedNodes();
    if (!nodes.length) return;
    const value = finite(rawValue, NaN);
    if (!Number.isFinite(value)) return;
    const node = nodes[0];
    switch (prop) {
      case 'x': node.matrix[4] += value - nodeDisplayInfo(node).centerX; break;
      case 'y': node.matrix[5] += value - nodeDisplayInfo(node).centerY; break;
      case 'width': {
        const info = nodeDisplayInfo(node);
        if (value <= 0.2) return;
        if (aspectLocked) {
          setNodeDisplayWidth(node, value);
          setNodeDisplayHeight(node, value * (info.height / Math.max(0.001, info.width)));
        } else {
          setNodeDisplayWidth(node, value);
        }
        break;
      }
      case 'height': {
        const info = nodeDisplayInfo(node);
        if (value <= 0.2) return;
        if (aspectLocked) {
          setNodeDisplayHeight(node, value);
          setNodeDisplayWidth(node, value * (info.width / Math.max(0.001, info.height)));
        } else {
          setNodeDisplayHeight(node, value);
        }
        break;
      }
      case 'rotation': setNodeRotation(node, value); break;
      case 'strokeWidth': node.strokeWidth = clamp(value, 0, 200); break;
      case 'opacity': node.opacity = clamp(value / 100, 0, 1); break;
      case 'radius': node.radius = clamp(value, 0, 5000); break;
      case 'points': node.points = clamp(Math.round(value), 3, 24); break;
      case 'sides': node.sides = clamp(Math.round(value), 3, 24); break;
      default: break;
    }
  }

  function onInspectorChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (mode === '3d') {
      on3DInspectorChange(event);
      return;
    }
    flushPendingNudge();

    if (target.matches('input[type="color"][data-color], input[type="color"][data-canvas-color]')) {
      finishLiveEdit();
      renderAll();
      scheduleSave();
      return;
    }

    if (target.matches('[data-range="innerRatio"]')) {
      finishLiveEdit();
      renderAll();
      return;
    }

    if (target.matches('[data-name="node"]')) {
      const node = selectedNodes()[0];
      if (!node) return;
      const value = target.value.trim() || SHAPE_META[node.type]?.label || '图形';
      if (value === node.name) return;
      runChange(() => { node.name = value; });
      return;
    }

    if (target.matches('[data-prop]')) {
      const prop = target.dataset.prop;
      const node = selectedNodes()[0];
      if (!node) return;
      const before = captureDocument();
      const previousSelection = [...selection];
      applyNumericProperty(prop, target.value);
      if (before !== captureDocument()) {
        pushPast(before, previousSelection);
        renderAll();
        scheduleSave();
      } else {
        renderAll();
      }
      return;
    }

    if (target.matches('[data-canvas]')) {
      const key = target.dataset.canvas;
      const value = clamp(finite(target.value, key === 'width' ? 1200 : 800), 100, 8000);
      if (value === doc.canvas[key]) return;
      runChange(() => { doc.canvas[key] = value; });
      return;
    }

    if (target.matches('[data-canvas-hex]')) {
      const value = target.value.trim();
      const color = normalizeColor(value.startsWith('#') ? value : `#${value}`, null);
      if (!color || color === 'none') {
        toast('请输入有效的颜色值，例如 #F2B441', 'error');
        renderInspector();
        return;
      }
      updateCanvasColor(color);
      return;
    }

    if (target.matches('[data-hex]')) {
      const node = selectedNodes()[0];
      if (!node) return;
      const value = target.value.trim();
      const color = normalizeColor(value.startsWith('#') ? value : `#${value}`, null);
      if (!color || color === 'none') {
        toast('请输入有效的颜色值，例如 #5558E6', 'error');
        renderInspector();
        return;
      }
      runChange(() => { updateFillOrStroke(node, target.dataset.hex, color); });
      return;
    }

  }

  function applyColorInput(target, commit) {
    const scope = target.dataset.color;
    const value = target.value;
    if (scope === 'fill' || scope === 'stroke') {
      const node = selectedNodes()[0];
      if (!node) return;
      updateFillOrStroke(node, scope, value);
    } else if (scope === 'canvas') {
      doc.canvas.background = normalizeColor(value, doc.canvas.background) || doc.canvas.background;
    }
    if (commit) {
      finishLiveEdit();
      renderAll();
      scheduleSave();
    } else {
      renderScene();
      updateSelectionOverlay();
      const swatch = target.closest('.swatch');
      if (swatch) swatch.style.setProperty('--swatch', value);
      const hex = els.inspectorScroll.querySelector(`[data-hex="${scope}"], [data-canvas-hex="${scope}"]`);
      if (hex) hex.value = value.toUpperCase();
    }
  }

  function onInspectorInput(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (mode === '3d') {
      on3DInspectorInput(event);
      return;
    }

    if (target.matches('input[type="color"][data-color]')) {
      beginLiveEdit();
      applyColorInput(target, false);
      return;
    }

    if (target.matches('[data-canvas-color]')) {
      beginLiveEdit();
      const value = target.value;
      doc.canvas.background = normalizeColor(value, doc.canvas.background) || doc.canvas.background;
      els.artboardRect.setAttribute('fill', doc.canvas.background);
      const swatch = target.closest('.swatch');
      if (swatch) swatch.style.setProperty('--swatch', value);
      const hex = els.inspectorScroll.querySelector('[data-canvas-hex]');
      if (hex) hex.value = value.toUpperCase();
      return;
    }

    if (target.matches('input[type="range"][data-range="innerRatio"]')) {
      const node = selectedNodes()[0];
      if (!node) return;
      beginLiveEdit();
      node.innerRatio = clamp(finite(target.value, 46) / 100, 0.08, 0.95);
      const row = target.closest('.range-row');
      if (row) {
        const value = row.querySelector('.range-value');
        if (value) value.textContent = `${target.value}%`;
        const percent = ((node.innerRatio - 0.08) / 0.87) * 100;
        target.style.setProperty('--fill', `${clamp(percent, 0, 100)}%`);
      }
      renderScene();
      updateSelectionOverlay();
      return;
    }

  }

  function updateCanvasColor(color) {
    if (!normalizeColor(color, null)) return;
    runChange(() => { doc.canvas.background = color; });
  }

  function onInspectorClick(event) {
    if (mode === '3d') {
      on3DInspectorClick(event);
      return;
    }
    flushPendingNudge();
    const actionElement = event.target.closest('[data-action]');
    const sidesButton = event.target.closest('[data-sides]');
    const presetButton = event.target.closest('[data-preset]');
    const rotateButton = event.target.closest('[data-rotate]');
    if (sidesButton) {
      const node = selectedNodes()[0];
      if (!node) return;
      runChange(() => { node.sides = clamp(Number(sidesButton.dataset.sides), 3, 24); });
      return;
    }
    if (presetButton) {
      const [width, height] = presetButton.dataset.preset.split('x').map(Number);
      runChange(() => {
        doc.canvas.width = width;
        doc.canvas.height = height;
      });
      window.setTimeout(() => fitView(), 20);
      return;
    }
    if (rotateButton) {
      const node = selectedNodes()[0];
      if (!node) return;
      runChange(() => { setNodeRotation(node, Number(rotateButton.dataset.rotate)); });
      return;
    }
    const alignButton = event.target.closest('[data-align]');
    if (alignButton) {
      alignSelection(alignButton.dataset.align);
      return;
    }
    if (!actionElement) return;
    const action = actionElement.dataset.action;
    const node = selectedNodes()[0];

    switch (action) {
      case 'delete': deleteSelection(); break;
      case 'duplicate': duplicateSelection(); break;
      case 'group': groupSelection(); break;
      case 'ungroup': ungroupSelection(); break;
      case 'fit-selection': fitSelection(); break;
      case 'fit-view': fitView(); break;
      case 'select-all': selectAll(); break;
      case 'save-template': saveSelectionAsTemplate(); break;
      case 'merge-template': mergeSelectionAsTemplate(); break;
      case 'clear-clip': clearSelectionClips(); break;
      case 'crop-border': startBorderCrop(); break;
      case 'load-example': loadExample(); break;
      case 'open-help': openModal(); break;
      case 'toggle-aspect':
        aspectLocked = !aspectLocked;
        renderInspector();
        break;
      case 'center-canvas': centerSelectionToCanvas(); break;
      case 'order-front': orderSelection('front'); break;
      case 'order-up': orderSelection('up'); break;
      case 'order-down': orderSelection('down'); break;
      case 'order-back': orderSelection('back'); break;
      case 'fill-none':
        if (!node) return;
        runChange(() => {
          if (node.fill === 'none') {
            node.fill = nextPaletteColor();
          } else {
            node.fill = 'none';
            if (node.strokeWidth === 0 && node.stroke === 'none') {
              node.stroke = '#1C1E27';
              node.strokeWidth = 1.5;
            }
          }
        });
        break;
      case 'stroke-none':
        if (!node) return;
        runChange(() => {
          if (node.stroke === 'none') {
            node.stroke = '#1C1E27';
            if (node.strokeWidth === 0) node.strokeWidth = 2;
          } else {
            node.stroke = 'none';
          }
        });
        break;
      default: break;
    }
  }

  function startLayerRename(id) {
    const is3D = mode === '3d';
    const node = is3D ? findTop3DNode(id) : findTopNode(id);
    if (!node) return;
    const rowSelector = is3D ? '[data-3d-layer-id]' : '[data-layer-id]';
    const row = [...els.layersList.querySelectorAll(rowSelector)]
      .find((entry) => (is3D ? entry.dataset['3dLayerId'] : entry.dataset.layerId) === id);
    if (!row) return;
    const existingInput = row.querySelector('.layer-name-input');
    if (existingInput) {
      existingInput.focus();
      existingInput.select();
      return;
    }
    const nameElement = row.querySelector('.layer-name');
    if (!nameElement) return;
    const input = document.createElement('input');
    input.className = 'layer-name-input';
    input.type = 'text';
    input.maxLength = 80;
    input.value = node.name;
    input.setAttribute('aria-label', '图层名称');
    nameElement.replaceWith(input);
    row.draggable = false;
    let finished = false;
    const finish = (save) => {
      if (finished) return;
      finished = true;
      const value = input.value.trim().slice(0, 80);
      if (save && value && value !== node.name) {
        runChange(() => { node.name = value; });
      } else {
        renderLayers();
      }
    };
    input.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') {
        event.preventDefault();
        finish(true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('pointerdown', (event) => event.stopPropagation());
    input.addEventListener('click', (event) => event.stopPropagation());
    input.focus();
    input.select();
  }

  function onLayersDoubleClick(event) {
    if (event.target.closest('[data-layer-action], [data-3d-layer-action]')) return;
    if (event.target.closest('.layer-name-input')) return;
    const row = event.target.closest('[data-layer-id], [data-3d-layer-id]');
    if (!row) return;
    const id = row.dataset.layerId || row.dataset['3dLayerId'];
    if (!id) return;
    event.preventDefault();
    startLayerRename(id);
  }

  function onLayersClick(event) {
    if (event.target.closest('.layer-name-input')) return;
    if (mode === '3d') {
      on3DLayersClick(event);
      return;
    }
    const action = event.target.closest('[data-layer-action]');
    const row = event.target.closest('[data-layer-id]');
    if (!row) return;
    commitFocusedInspectorField();
    const id = row.dataset.layerId;
    const node = findTopNode(id);
    if (!node) return;
    if (action) {
      event.stopPropagation();
      runChange(() => {
        if (action.dataset.layerAction === 'visible') node.visible = node.visible === false;
        if (action.dataset.layerAction === 'locked') node.locked = !node.locked;
      });
      if (node.locked && selection.includes(node.id)) {
        // Keep the layer selected; handles disappear while locked.
        renderAll();
      }
      return;
    }
    if (event.detail === 2) {
      event.preventDefault();
      startLayerRename(id);
      return;
    }
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      toggleSelection(id);
    } else {
      selection = [id];
      activeTool = 'select';
      updateToolUI();
      renderAll();
    }
  }

  function onLayerDragStart(event) {
    const row = event.target.closest('[data-layer-id]');
    if (!row) return;
    layerDragId = row.dataset.layerId;
    row.classList.add('is-dragging');
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', layerDragId);
    }
  }

  function clearLayerDropMarkers() {
    for (const row of $$('.layer-row', els.layersList)) {
      row.classList.remove('is-drop-before', 'is-drop-after');
    }
  }

  function onLayerDragOver(event) {
    if (!layerDragId) return;
    const row = event.target.closest('[data-layer-id]');
    if (!row || row.dataset.layerId === layerDragId) return;
    event.preventDefault();
    clearLayerDropMarkers();
    const rect = row.getBoundingClientRect();
    row.classList.add(event.clientY < rect.top + rect.height / 2 ? 'is-drop-before' : 'is-drop-after');
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }

  function onLayerDrop(event) {
    if (!layerDragId) return;
    const row = event.target.closest('[data-layer-id]');
    if (!row) return;
    event.preventDefault();
    const targetId = row.dataset.layerId;
    const position = row.classList.contains('is-drop-after') ? 'after' : 'before';
    clearLayerDropMarkers();
    if (targetId === layerDragId) {
      layerDragId = null;
      return;
    }
    const display = [...doc.nodes].reverse();
    const fromIndex = display.findIndex((node) => node.id === layerDragId);
    if (fromIndex < 0) { layerDragId = null; return; }
    const [moved] = display.splice(fromIndex, 1);
    let targetIndex = display.findIndex((node) => node.id === targetId);
    if (targetIndex < 0) targetIndex = display.length - 1;
    display.splice(position === 'after' ? targetIndex + 1 : targetIndex, 0, moved);
    runChange(() => {
      doc.nodes = display.reverse();
    });
    layerDragId = null;
  }

  function onLayerDragEnd() {
    layerDragId = null;
    clearLayerDropMarkers();
    for (const row of $$('.layer-row', els.layersList)) row.classList.remove('is-dragging');
  }

  /* ------------------------------------------------------------------ *
   * Context menu behaviour
   * ------------------------------------------------------------------ */

  function onContextMenu(event) {
    if (mode === '3d') return;
    if (!els.shortcutsModal.hidden) return;
    if (event.target.closest('.canvas-floating, .empty-card, .artboard-badge')) return;
    event.preventDefault();
    commitFocusedInspectorField();
    flushPendingNudge();
    if (event.target.closest('[data-handle]')) return;
    const shape = event.target.closest('[data-node-id]');
    const node = shape ? findTopNode(shape.dataset.nodeId) : null;
    buildContextMenu(event.clientX, event.clientY, node);
  }

  function onContextMenuClick(event) {
    const button = event.target.closest('[data-context]');
    if (!button) return;
    const action = button.dataset.context;
    closeContextMenu();
    switch (action) {
      case 'duplicate': duplicateSelection(); break;
      case 'crop-border': startBorderCrop(); break;
      case 'rename-layer':
        if (selection.length === 1) startLayerRename(selection[0]);
        break;
      case 'group': groupSelection(); break;
      case 'ungroup': ungroupSelection(); break;
      case 'order-front': orderSelection('front'); break;
      case 'order-back': orderSelection('back'); break;
      case 'delete': deleteSelection(); break;
      case 'select-all': selectAll(); break;
      case 'fit-view': fitView(); break;
      case 'load-example': loadExample(); break;
      default: break;
    }
  }

  /* ------------------------------------------------------------------ *
   * Import / export
   * ------------------------------------------------------------------ */

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  }

  function safeFileName(name, fallback = '形构作品') {
    const clean = String(name || '').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
    return clean || fallback;
  }

  function exportJSON() {
    flushPendingNudge();
    const filename = `${safeFileName(doc.name)}.json`;
    const payload = { ...doc, savedAt: new Date().toISOString() };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }), filename);
    toast('工程文件已导出，可随时重新导入', 'success', 2400);
  }

  function buildExportSVG(options = {}) {
    const { width, height, background } = doc.canvas;
    const includeBackground = options.background !== false;
    const scene = doc.nodes.map((node) => renderNodeMarkup(node, false, true)).join('\n');
    const clipDefs = renderClipDefs(doc.nodes);
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${round(width, 2)}" height="${round(height, 2)}" viewBox="0 0 ${round(width, 2)} ${round(height, 2)}">
  <title>${escapeHTML(doc.name)}</title>
  <desc>Created with ShapeCraft · 形构工坊</desc>
${clipDefs ? `  <defs>${clipDefs}</defs>\n` : ''}${includeBackground ? `  <rect data-shapecraft="background" x="0" y="0" width="${round(width, 2)}" height="${round(height, 2)}" fill="${escapeAttr(background)}"/>\n` : ''}  <g id="artwork">
${scene.split('\n').map((line) => `    ${line}`).join('\n')}
  </g>
</svg>`;
  }

  function exportSVG() {
    flushPendingNudge();
    const filename = `${safeFileName(doc.name)}.svg`;
    downloadBlob(new Blob([buildExportSVG()], { type: 'image/svg+xml;charset=utf-8' }), filename);
    toast('SVG 矢量图已导出', 'success', 2200);
  }

  function loadImageFromURL(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('无法渲染 SVG 图像'));
      image.src = url;
    });
  }

  async function exportPNG() {
    flushPendingNudge();
    const width = doc.canvas.width;
    const height = doc.canvas.height;
    const maxSide = 6000;
    const scale = clamp(Math.min(2, maxSide / Math.max(width, height)), 0.5, 2);
    const svg = buildExportSVG();
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const image = await loadImageFromURL(url);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pngBlob = await new Promise((resolve, reject) => {
        canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('PNG 编码失败'))), 'image/png');
      });
      const density = Math.abs(scale - 2) < 0.01 ? '@2x' : `@${round(scale, 2)}x`;
      downloadBlob(pngBlob, `${safeFileName(doc.name)}${density}.png`);
      toast(`PNG 图片已导出 · ${canvas.width} × ${canvas.height}`, 'success', 2400);
    } catch (error) {
      console.error(error);
      toast('PNG 导出失败，请尝试导出 SVG', 'error', 3000);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function exportGLB() {
    if (!threeInitialized || !threeRoot) {
      toast('3D 场景尚未准备好', 'error', 2400);
      return;
    }
    if (!doc.scene3d.nodes.length) {
      toast('3D 场景中还没有对象', 'error', 2400);
      return;
    }
    if (!THREE.GLTFExporter) {
      toast('GLB 导出器未加载', 'error', 2400);
      return;
    }
    flushPendingNudge();
    try {
      threeRoot.updateMatrixWorld(true);
      const clone = threeRoot.clone(true);
      const exporter = new THREE.GLTFExporter();
      exporter.parse(clone, (result) => {
        if (!result) {
          toast('GLB 导出失败', 'error', 3000);
          return;
        }
        downloadBlob(
          new Blob([result], { type: 'model/gltf-binary' }),
          `${safeFileName(doc.name)}-3d.glb`
        );
        toast('GLB 3D 模型已导出', 'success', 2400);
      }, { binary: true, onlyVisible: true });
    } catch (error) {
      console.error(error);
      toast('GLB 导出失败，请稍后重试', 'error', 3000);
    }
  }

  async function export3DPNG() {
    if (!threeInitialized || !threeRenderer || !threeScene || !threeCamera) {
      toast('3D 场景尚未准备好', 'error', 2400);
      return;
    }
    if (!doc.scene3d.nodes.length) {
      toast('3D 场景中还没有对象', 'error', 2400);
      return;
    }
    const host = els.threeCanvasHost;
    const rect = host.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) {
      toast('3D 画布尺寸异常，无法导出', 'error', 2400);
      return;
    }
    const oldRatio = threeRenderer.getPixelRatio();
    const helpersVisible = threeHelperGroup ? threeHelperGroup.visible : true;
    const gizmoVisible = threeTransform ? threeTransform.visible : false;
    const mcHighlightVisible = threeMcHighlight ? threeMcHighlight.visible : false;
    const batchGhostVisible = threeBatchGhost ? threeBatchGhost.visible : false;
    try {
      if (threeHelperGroup) threeHelperGroup.visible = false;
      if (threeTransform) threeTransform.visible = false;
      if (threeMcHighlight) threeMcHighlight.visible = false;
      if (threeBatchGhost) threeBatchGhost.visible = false;
      threeRenderer.setPixelRatio(2);
      threeRenderer.setSize(rect.width, rect.height, false);
      threeCamera.aspect = rect.width / rect.height;
      threeCamera.updateProjectionMatrix();
      threeRenderer.render(threeScene, threeCamera);
      const source = threeRenderer.domElement;
      const output = document.createElement('canvas');
      output.width = source.width;
      output.height = source.height;
      const context = output.getContext('2d');
      const width = output.width;
      const height = output.height;
      const base = toHex6(doc.scene3d.background, '#E9EDF4');
      context.fillStyle = base;
      context.fillRect(0, 0, width, height);
      const glow = context.createRadialGradient(width * 0.5, height * 0.04, 0, width * 0.5, height * 0.04, Math.max(width, height) * 0.78);
      glow.addColorStop(0, 'rgba(255,255,255,0.94)');
      glow.addColorStop(0.55, 'rgba(255,255,255,0.18)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
      const floorShade = context.createLinearGradient(0, height * 0.62, 0, height);
      floorShade.addColorStop(0, 'rgba(52,58,78,0)');
      floorShade.addColorStop(1, 'rgba(52,58,78,0.09)');
      context.fillStyle = floorShade;
      context.fillRect(0, 0, width, height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(source, 0, 0, width, height);
      const blob = await new Promise((resolve, reject) => {
        output.toBlob((value) => (value ? resolve(value) : reject(new Error('PNG 编码失败'))), 'image/png');
      });
      downloadBlob(blob, `${safeFileName(doc.name)}-3d@2x.png`);
      toast(`3D 快照已导出 · ${width} × ${height}`, 'success', 2400);
    } catch (error) {
      console.error(error);
      toast('3D 快照导出失败', 'error', 3000);
    } finally {
      if (threeHelperGroup) threeHelperGroup.visible = helpersVisible;
      if (threeTransform) threeTransform.visible = gizmoVisible;
      if (threeMcHighlight) threeMcHighlight.visible = mcHighlightVisible;
      if (threeBatchGhost) threeBatchGhost.visible = batchGhostVisible;
      threeRenderer.setPixelRatio(oldRatio);
      resizeThree();
      if (mode === '3d') threeRenderer.render(threeScene, threeCamera);
    }
  }

  function handleExport(type) {
    setExportMenu(false);
    if (type === 'json') exportJSON();
    else if (type === 'svg') exportSVG();
    else if (type === 'png') exportPNG();
    else if (type === 'glb') exportGLB();
    else if (type === 'png3d') export3DPNG();
  }

  function ensureUniqueId(seen) {
    let id = uid();
    while (seen.has(id)) id = uid();
    seen.add(id);
    return id;
  }

  function sanitizeNode(raw, options, depth = 0) {
    if (!raw || typeof raw !== 'object' || depth > 8) return null;
    if (!ALL_TYPES.includes(raw.type)) {
      options.warnings.push('跳过未知图形类型');
      return null;
    }
    const type = raw.type;
    const id = ensureUniqueId(options.ids);
    const matrix = sanitizeImportedMatrix(raw.matrix);
    const opacity = clamp(finite(raw.opacity, 1), 0, 1);
    const visible = raw.visible !== false;
    const locked = raw.locked === true;
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : nextNodeName(type, options.materialized);
    if (type === 'group') {
      if (!Array.isArray(raw.children)) return null;
      const children = [];
      for (const child of raw.children) {
        const clean = sanitizeNode(child, options, depth + 1);
        if (clean) children.push(clean);
      }
      if (!children.length) {
        options.warnings.push('跳过空组合');
        return null;
      }
      return {
        id,
        type,
        name,
        matrix,
        opacity,
        visible,
        locked,
        clips: sanitizeClipPolygons(raw.clips),
        shapeClips: sanitizeShapeClips(raw),
        children
      };
    }
    const width = clamp(finite(raw.w, 100), 1, 20000);
    const height = clamp(finite(raw.h, 100), 1, 20000);
    const node = {
      id,
      type,
      name,
      matrix,
      w: width,
      h: height,
      clips: sanitizeClipPolygons(raw.clips),
      shapeClips: sanitizeShapeClips(raw),
      fill: normalizeColor(raw.fill, '#5558E6') || '#5558E6',
      stroke: normalizeColor(raw.stroke, '#1C1E27') || '#1C1E27',
      strokeWidth: clamp(finite(raw.strokeWidth, 0), 0, 200),
      opacity,
      visible,
      locked,
      radius: clamp(finite(raw.radius, type === 'rect' ? 18 : 0), 0, 5000),
      points: clamp(Math.round(finite(raw.points, 5)), 3, 24),
      innerRatio: clamp(finite(raw.innerRatio, 0.46), 0.08, 0.95),
      sides: clamp(Math.round(finite(raw.sides, 6)), 3, 24),
      closed: raw.closed !== false,
      pts: null
    };
    if (type === 'poly') {
      if (Array.isArray(raw.pts) && raw.pts.length >= 2) {
        node.pts = raw.pts.slice(0, 200).map((point) => ({
          x: clamp(finite(point && point.x, 0), -20000, 20000),
          y: clamp(finite(point && point.y, 0), -20000, 20000)
        }));
      } else if (raw.w && raw.h) {
        node.pts = [
          { x: -node.w / 2, y: -node.h / 2 },
          { x: node.w / 2, y: node.h / 2 }
        ];
      } else {
        options.warnings.push('跳过缺少点数据的路径');
        return null;
      }
    }
    options.materialized.push(node);
    return node;
  }

  function sanitize3DNode(raw, options, depth = 0) {
    if (!raw || typeof raw !== 'object' || depth > 8) return null;
    const allowed = [...Object.keys(PRIMITIVES_3D), 'group'];
    if (!allowed.includes(raw.type)) {
      options.warnings.push('跳过未知 3D 类型');
      return null;
    }
    const type = raw.type;
    const id = ensureUniqueId(options.ids);
    const name = typeof raw.name === 'string' && raw.name.trim()
      ? raw.name.trim().slice(0, 80)
      : next3DName(type, options.materialized);
    const position = raw.position || {};
    const rotation = raw.rotation || {};
    const scaleRaw = raw.scale || {};
    const scale = {
      x: clamp(finite(scaleRaw.x, 1), 0.05, 20),
      y: clamp(finite(scaleRaw.y, 1), 0.05, 20),
      z: clamp(finite(scaleRaw.z, 1), 0.05, 20)
    };
    if (type === 'group') {
      if (!Array.isArray(raw.children)) return null;
      const children = [];
      for (const child of raw.children) {
        const clean = sanitize3DNode(child, options, depth + 1);
        if (clean) children.push(clean);
      }
      if (!children.length) {
        options.warnings.push('跳过空 3D 组合');
        return null;
      }
      return {
        id,
        type,
        name,
        position: {
          x: clamp(finite(position.x, 0), -100000, 100000),
          y: clamp(finite(position.y, 0), -100000, 100000),
          z: clamp(finite(position.z, 0), -100000, 100000)
        },
        rotation: {
          x: finite(rotation.x, 0),
          y: finite(rotation.y, 0),
          z: finite(rotation.z, 0)
        },
        scale,
        visible: raw.visible !== false,
        locked: raw.locked === true,
        mcCellOutline: raw.mcCellOutline === true,
        children
      };
    }
    let color = normalizeColor(raw.color, null);
    if (!color || color === 'none') color = nextPaletteColor3D();
    const node = {
      id,
      type,
      name,
      position: {
        x: clamp(finite(position.x, 0), -100000, 100000),
        y: clamp(finite(position.y, PRIMITIVES_3D[type].restHeight), -100000, 100000),
        z: clamp(finite(position.z, 0), -100000, 100000)
      },
      rotation: {
        x: finite(rotation.x, 0),
        y: finite(rotation.y, 0),
        z: finite(rotation.z, 0)
      },
      scale,
      color,
      opacity: clamp(finite(raw.opacity, 1), 0, 1),
      metalness: clamp(finite(raw.metalness, 0.08), 0, 1),
      roughness: clamp(finite(raw.roughness, 0.38), 0, 1),
      visible: raw.visible !== false,
      locked: raw.locked === true
    };
    options.materialized.push(node);
    return node;
  }

  function sanitize3DScene(raw, warnings = []) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.nodes)) {
      return createScene3D();
    }
    if (raw.nodes.length > 2000) warnings.push('3D 对象数量超出限制，已截断');
    const ids = new Set();
    const materialized = [];
    const nodes = [];
    for (const item of raw.nodes.slice(0, 2000)) {
      const clean = sanitize3DNode(item, { ids, warnings, materialized }, 0);
      if (clean) nodes.push(clean);
    }
    return createScene3D({
      nodes,
      background: raw.background,
      grid: raw.grid,
      shadows: raw.shadows
    });
  }

  function sanitizeDocument(raw, options = {}) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('文件内容不是有效的作品数据');
    }
    const warnings = [];
    const width = clamp(finite(raw.canvas && raw.canvas.width, 1200), 100, 8000);
    const height = clamp(finite(raw.canvas && raw.canvas.height, 800), 100, 8000);
    const background = normalizeColor(raw.canvas && raw.canvas.background, '#FFFFFF') || '#FFFFFF';
    if (!Array.isArray(raw.nodes)) throw new Error('作品数据缺少图层列表');
    if (raw.nodes.length > 5000) throw new Error('图层数量超出限制');
    const ids = new Set();
    const materialized = [];
    const cleanNodes = [];
    for (const item of raw.nodes) {
      const clean = sanitizeNode(item, { ids, warnings, materialized }, 0);
      if (clean) cleanNodes.push(clean);
    }
    const scene3d = sanitize3DScene(raw.scene3d, warnings);
    return {
      document: createDocument({
        name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : '导入作品',
        width,
        height,
        background,
        nodes: cleanNodes,
        scene3d
      }),
      warnings
    };
  }

  function parseViewBox(value) {
    if (!value) return null;
    const parts = String(value).trim().split(/[\s,]+/).map(Number);
    if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
    if (parts[2] <= 0 || parts[3] <= 0) return null;
    return { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
  }

  function parseTransformString(value) {
    let matrix = [...IDENTITY];
    if (!value) return matrix;
    const expression = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
    let match;
    while ((match = expression.exec(value))) {
      const name = match[1].toLowerCase();
      const args = match[2].trim().split(/[\s,]+/).map(Number).filter((entry) => Number.isFinite(entry));
      let transform = [...IDENTITY];
      if (name === 'matrix' && args.length === 6) transform = args;
      else if (name === 'translate' && args.length >= 1) transform = translation(args[0], args[1] || 0);
      else if (name === 'scale' && args.length >= 1) transform = scaling(args[0], args.length > 1 ? args[1] : args[0]);
      else if (name === 'rotate' && args.length >= 1) {
        const angle = args[0];
        if (args.length >= 3) {
          transform = multiply(
            multiply(translation(args[1], args[2]), rotation(angle)),
            translation(-args[1], -args[2])
          );
        } else {
          transform = rotation(angle);
        }
      } else if (name === 'skewx' && args.length >= 1) {
        transform = [1, 0, Math.tan((args[0] * Math.PI) / 180), 1, 0, 0];
      } else if (name === 'skewy' && args.length >= 1) {
        transform = [1, Math.tan((args[0] * Math.PI) / 180), 0, 1, 0, 0];
      }
      matrix = multiply(matrix, transform);
    }
    return matrix;
  }

  function svgStyle(element, inheritedStyle) {
    const style = { ...inheritedStyle };
    const props = ['fill', 'stroke', 'stroke-width', 'fill-opacity', 'stroke-opacity'];
    for (const prop of props) {
      if (element.hasAttribute(prop)) style[prop] = element.getAttribute(prop);
    }
    const inline = element.getAttribute('style');
    if (inline) {
      for (const declaration of inline.split(';')) {
        const [key, ...rest] = declaration.split(':');
        if (!key || !rest.length) continue;
        const cleanKey = key.trim().toLowerCase();
        if (props.includes(cleanKey)) style[cleanKey] = rest.join(':').trim();
      }
    }
    return style;
  }

  function elementOpacity(element) {
    let opacity = finite(element.getAttribute('opacity'), 1);
    const inline = element.getAttribute('style');
    if (inline) {
      for (const declaration of inline.split(';')) {
        const [key, ...rest] = declaration.split(':');
        if (key && rest.length && key.trim().toLowerCase() === 'opacity') {
          opacity = finite(parseFloat(rest.join(':').trim()), opacity);
        }
      }
    }
    return clamp(opacity, 0, 1);
  }

  function parsePoints(value) {
    if (!value) return [];
    const numbers = String(value).trim().split(/[\s,]+/).map(Number).filter((number) => Number.isFinite(number));
    const points = [];
    for (let index = 0; index + 1 < numbers.length; index += 2) {
      points.push({ x: numbers[index], y: numbers[index + 1] });
    }
    return points;
  }

  function parseSVGDocument(text, filename) {
    const parser = new DOMParser();
    const svg = parser.parseFromString(text, 'image/svg+xml');
    const root = svg.documentElement;
    if (!root || root.nodeName.toLowerCase() !== 'svg') throw new Error('不是有效的 SVG 文件');
    if (root.querySelector('parsererror')) throw new Error('SVG 解析失败，文件可能已损坏');
    const viewBox = parseViewBox(root.getAttribute('viewBox')) || {
      x: 0,
      y: 0,
      width: clamp(finite(parseFloat(root.getAttribute('width')), 800), 1, 100000),
      height: clamp(finite(parseFloat(root.getAttribute('height')), 600), 1, 100000)
    };
    const matchesCanvas = Math.abs(viewBox.width - doc.canvas.width) < 1.5
      && Math.abs(viewBox.height - doc.canvas.height) < 1.5;
    const fitScale = matchesCanvas
      ? 1
      : Math.min(
        (doc.canvas.width * 0.72) / viewBox.width,
        (doc.canvas.height * 0.72) / viewBox.height,
        2.5
      );
    const rootMatrix = multiply(
      multiply(
        translation(doc.canvas.width / 2, doc.canvas.height / 2),
        scaling(fitScale)
      ),
      translation(-viewBox.x - viewBox.width / 2, -viewBox.y - viewBox.height / 2)
    );
    const backgroundElement = root.querySelector('rect[data-shapecraft="background"]');
    const importedBackground = backgroundElement
      ? normalizeColor(backgroundElement.getAttribute('fill'), null)
      : null;
    const warnings = [];
    const nodes = [];
    let skipped = 0;

    function addShape(type, options) {
      const node = createShapeNode(type, {
        ...options,
        namesFrom: nodes
      });
      node.name = nextNodeName(type, nodes);
      nodes.push(node);
      return node;
    }

    function visit(element, parentMatrix, inheritedStyle, inheritedOpacity) {
      const tag = element.nodeName.toLowerCase();
      const localTransform = parseTransformString(element.getAttribute('transform'));
      const matrix = multiply(parentMatrix, localTransform);
      const style = svgStyle(element, inheritedStyle);
      const opacity = inheritedOpacity * elementOpacity(element);
      const fill = style.fill === 'none' || String(style.fill || '').startsWith('url(') ? 'none' : (normalizeColor(style.fill, '#000000') || '#000000');
      const stroke = style.stroke === 'none' || !style.stroke || String(style.stroke).startsWith('url(') ? 'none' : (normalizeColor(style.stroke, '#000000') || '#000000');
      const strokeWidth = clamp(finite(parseFloat(style['stroke-width']), 1), 0, 200);
      const common = { fill, stroke, strokeWidth, opacity };

      if (tag === 'svg' || tag === 'g') {
        for (const child of element.children) {
          visit(child, matrix, style, opacity);
        }
        return;
      }
      if (tag === 'defs' || tag === 'title' || tag === 'desc' || tag === 'metadata' || tag === 'style') return;
      if (tag === 'rect') {
        if (element.getAttribute('data-shapecraft') === 'background') return;
        const width = finite(parseFloat(element.getAttribute('width')), 0);
        const height = finite(parseFloat(element.getAttribute('height')), 0);
        if (width <= 0 || height <= 0) { skipped += 1; return; }
        const x = finite(parseFloat(element.getAttribute('x')), 0);
        const y = finite(parseFloat(element.getAttribute('y')), 0);
        const rx = finite(parseFloat(element.getAttribute('rx') || element.getAttribute('ry')), 0);
        const node = addShape('rect', {
          width, height, radius: rx,
          matrix: multiply(matrix, translation(x + width / 2, y + height / 2)),
          ...common
        });
        node.name = '矩形 · SVG';
        if (node.fill === 'none' && node.stroke === 'none') { nodes.pop(); skipped += 1; }
        return;
      }
      if (tag === 'circle' || tag === 'ellipse') {
        const r = finite(parseFloat(element.getAttribute('r')), 0);
        const rx = tag === 'circle' ? r : finite(parseFloat(element.getAttribute('rx')), 0);
        const ry = tag === 'circle' ? r : finite(parseFloat(element.getAttribute('ry')), 0);
        if (rx <= 0 || ry <= 0) { skipped += 1; return; }
        const cx = finite(parseFloat(element.getAttribute('cx')), 0);
        const cy = finite(parseFloat(element.getAttribute('cy')), 0);
        const node = addShape('ellipse', {
          width: rx * 2, height: ry * 2,
          matrix: multiply(matrix, translation(cx, cy)),
          ...common
        });
        node.name = '椭圆 · SVG';
        if (node.fill === 'none' && node.stroke === 'none') { nodes.pop(); skipped += 1; }
        return;
      }
      if (tag === 'polygon' || tag === 'polyline' || tag === 'line') {
        let points;
        if (tag === 'line') {
          points = [
            { x: finite(parseFloat(element.getAttribute('x1')), 0), y: finite(parseFloat(element.getAttribute('y1')), 0) },
            { x: finite(parseFloat(element.getAttribute('x2')), 0), y: finite(parseFloat(element.getAttribute('y2')), 0) }
          ];
        } else {
          points = parsePoints(element.getAttribute('points'));
        }
        if (points.length < 2) { skipped += 1; return; }
        const bounds = boundsFromPoints(points);
        if (bounds.width < 0.0001 || bounds.height < 0.0001) { skipped += 1; return; }
        const relative = points.map((point) => ({
          x: point.x - (bounds.minX + bounds.maxX) / 2,
          y: point.y - (bounds.minY + bounds.maxY) / 2
        }));
        const closed = tag === 'polygon';
        const node = addShape('poly', {
          width: Math.max(bounds.width, 0.001),
          height: Math.max(bounds.height, 0.001),
          pts: relative,
          closed,
          matrix: multiply(matrix, translation((bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2)),
          ...common,
          fill: closed ? fill : 'none',
          stroke: closed ? stroke : (stroke === 'none' ? '#1C1E27' : stroke),
          strokeWidth: closed ? strokeWidth : Math.max(strokeWidth, 1)
        });
        node.name = tag === 'line' ? '线条 · SVG' : '路径 · SVG';
        if (node.fill === 'none' && node.stroke === 'none') { nodes.pop(); skipped += 1; }
        return;
      }
      if (tag === 'path') {
        skipped += 1;
        return;
      }
      if (['clipPath', 'mask', 'use', 'image', 'text', 'filter', 'linearGradient', 'radialGradient'].includes(tag)) {
        skipped += 1;
        return;
      }
    }

    const rootStyle = {
      fill: '#000000',
      stroke: 'none',
      'stroke-width': '1',
      'fill-opacity': '1',
      'stroke-opacity': '1'
    };
    visit(root, rootMatrix, rootStyle, 1);
    if (!nodes.length) {
      throw new Error(skipped ? '该 SVG 只包含暂不支持的元素（如路径或文本）' : 'SVG 中没有可导入的图形');
    }
    const group = makeExampleGroup(nodes, safeFileName(filename.replace(/\.svg$/i, ''), '导入的 SVG'));
    group.name = safeFileName(filename.replace(/\.svg$/i, ''), '导入的 SVG').slice(0, 80);
    return { group, nodes, skipped, warnings, background: importedBackground };
  }

  function importSVG(text, filename) {
    const result = parseSVGDocument(text, filename);
    const wasEmpty = doc.nodes.length === 0;
    const was3D = mode === '3d';
    runChange(() => {
      if (wasEmpty && result.background && result.background !== 'none') {
        doc.canvas.background = result.background;
      }
      doc.nodes.push(result.group);
      selection = [result.group.id];
      selection3d = [];
      activeTool = 'select';
    });
    if (was3D) setMode('2d');
    window.setTimeout(() => fitSelection(), 30);
    const suffix = result.skipped ? `，跳过 ${result.skipped} 个不支持的元素` : '';
    toast(`已导入 ${result.nodes.length} 个图形${suffix}`, result.skipped ? 'default' : 'success', 3200);
  }

  function importJSON(text, filename) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      throw new Error('JSON 解析失败，请确认文件内容完整');
    }
    const result = sanitizeDocument(parsed);
    runChange(() => {
      doc = result.document;
      selection = [];
      selection3d = [];
      activeTool = 'select';
    });
    if (mode === '3d' && !doc.scene3d.nodes.length && doc.nodes.length) {
      setMode('2d');
    } else if (mode === '2d' && !doc.nodes.length && doc.scene3d.nodes.length) {
      setMode('3d');
    }
    if (mcMode && mode === '3d' && normalizeAllBlockSizes() > 0) {
      renderAll();
      scheduleSave();
    }
    window.setTimeout(() => {
      if (mode === '3d') fit3DView();
      else fitView();
    }, 40);
    const warning = result.warnings.length ? `，${result.warnings[0]}` : '';
    toast(`已导入作品「${doc.name}」${warning}`, 'success', 3000);
  }

  async function importFile(file) {
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      toast('文件超过 8MB，无法导入', 'error', 3200);
      return;
    }
    const extension = (file.name.split('.').pop() || '').toLowerCase();
    try {
      const text = await file.text();
      if (extension === 'svg') {
        importSVG(text, file.name);
      } else if (extension === 'json' || extension === 'shapecraft') {
        importJSON(text, file.name);
      } else {
        if (/^\s*<svg[\s>]/i.test(text)) importSVG(text, file.name);
        else importJSON(text, file.name);
      }
    } catch (error) {
      console.warn('Import failed:', error.message);
      toast(error.message || '导入失败，请检查文件格式', 'error', 3600);
    }
  }

  /* ------------------------------------------------------------------ *
   * Event wiring & boot
   * ------------------------------------------------------------------ */

  function loadInitialDocument() {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const result = sanitizeDocument(JSON.parse(saved));
        doc = result.document;
        selection = [];
        setSaveState('已恢复本地草稿', 'is-saved');
        return;
      }
    } catch (error) {
      console.warn('Unable to restore draft:', error);
    }
    doc = createDocument();
    setSaveState('更改将自动保存', '');
  }

  /* ------------------------------------------------------------------ *
   * Custom shape templates
   * ------------------------------------------------------------------ */

  function templateModeLabel(templateMode) {
    return templateMode === '3d' ? '3D' : '2D';
  }

  function templateShapeCount2D(node) {
    if (!node) return 0;
    return collectNodes([node]).filter((item) => item.type !== 'group').length;
  }

  function templateShapeCount3D(node) {
    if (!node) return 0;
    return node.type === 'group' ? count3DShapes(node.children || []) : 1;
  }

  function templateSourceLabel2D(node) {
    if (!node) return '图形';
    if (node.type === 'group') {
      return `组合 · ${templateShapeCount2D(node)} 个图形`;
    }
    return SHAPE_META[node.type] ? SHAPE_META[node.type].label : '图形';
  }

  function templateSourceLabel3D(node) {
    if (!node) return '3D 对象';
    if (node.type === 'group') {
      return `组合 · ${templateShapeCount3D(node)} 个体块`;
    }
    return PRIMITIVES_3D[node.type] ? PRIMITIVES_3D[node.type].label : '3D 对象';
  }

  function normalizeTemplateSize(rawSize) {
    if (!rawSize || typeof rawSize !== 'object') return null;
    const x = finite(rawSize.x, 0);
    const y = finite(rawSize.y, 0);
    const z = finite(rawSize.z, 0);
    const max = Math.max(x, y, z);
    if (!(max > 0)) return null;
    return { x: round(x, 4), y: round(y, 4), z: round(z, 4), max: round(max, 4) };
  }

  function defaultTemplateMCScale(size) {
    return size && size.max > 1.0001 ? 'fit' : 'original';
  }

  function template3DSize(template) {
    if (!template || template.mode !== '3d') return null;
    const stored = normalizeTemplateSize(template.size);
    if (stored) {
      template.size = stored;
      if (template.mcScale !== 'original' && template.mcScale !== 'fit') {
        template.mcScale = defaultTemplateMCScale(stored);
      }
      return stored;
    }
    if (typeof THREE === 'undefined' || !template.payload || !template.payload.node) return null;
    try {
      const clone = deepClone(template.payload.node);
      const group = new THREE.Group();
      const object = build3DObject(clone, group, false);
      group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(object);
      const size = templateSizeFromBox(box);
      group.remove(object);
      disposeThreeObject(object);
      if (size) {
        template.size = size;
        if (template.mcScale !== 'original' && template.mcScale !== 'fit') {
          template.mcScale = defaultTemplateMCScale(size);
        }
      }
      return size;
    } catch (error) {
      console.warn('Unable to measure template size:', error);
      return null;
    }
  }

  function templateMCScaleLabel(template, size = null) {
    const bounds = size || template3DSize(template);
    if (!bounds || bounds.max <= 1.0001) return '1 格';
    return template.mcScale === 'original' ? '按原样' : '缩到 1 格';
  }

  function templateFitsSingleBlock(template) {
    if (!template || template.mode !== '3d') return false;
    const size = template3DSize(template);
    if (!size) return template.mcScale !== 'original';
    if (size.max <= 1.0001) return true;
    return template.mcScale !== 'original';
  }

  function templateSourceIcon(template) {
    if (!template || !template.payload || !template.payload.node) return 'i-template';
    const node = template.payload.node;
    if (node.type === 'group') return 'i-group';
    if (template.mode === '2d') return SHAPE_META[node.type] ? SHAPE_META[node.type].icon : 'i-template';
    return PRIMITIVES_3D[node.type] ? PRIMITIVES_3D[node.type].icon : 'i-template';
  }

  function clearTemplateFlags2D(node) {
    if (!node) return;
    node.visible = true;
    node.locked = false;
    if (node.type === 'group' && Array.isArray(node.children)) {
      node.children.forEach(clearTemplateFlags2D);
    }
  }

  function clearTemplateFlags3D(node) {
    if (!node) return;
    node.visible = true;
    node.locked = false;
    if (node.type === 'group' && Array.isArray(node.children)) {
      node.children.forEach(clearTemplateFlags3D);
    }
  }

  function sanitizeTemplateRecord(raw) {
    if (!raw || (raw.mode !== '2d' && raw.mode !== '3d')) return null;
    const rawNode = raw.payload && raw.payload.node;
    if (!rawNode || typeof rawNode !== 'object') return null;
    if (rawNode.type !== 'group') {
      if (raw.mode === '2d' && !SHAPE_TYPES.includes(rawNode.type)) return null;
      if (raw.mode === '3d' && !PRIMITIVES_3D[rawNode.type]) return null;
    } else if (!Array.isArray(rawNode.children)) {
      return null;
    }
    let node;
    try {
      node = deepClone(rawNode);
      if (node.type === 'group') {
        node.matrix = normalizeMatrix(node.matrix);
      } else if (raw.mode === '2d') {
        node = createShapeNode(node.type, node);
      } else {
        node = createShape3D(node.type, node);
      }
      if (!node) return null;
      clearTemplateFlags2D(node);
      clearTemplateFlags3D(node);
    } catch (error) {
      return null;
    }
    const now = new Date().toISOString();
    const sourceLabel = raw.mode === '2d'
      ? templateSourceLabel2D(node)
      : templateSourceLabel3D(node);
    const name = String(raw.name || '自定义模板').trim().slice(0, 48) || '自定义模板';
    const size = raw.mode === '3d' ? normalizeTemplateSize(raw.size) : null;
    const mcScale = raw.mode === '3d'
      ? (raw.mcScale === 'original' || raw.mcScale === 'fit'
        ? raw.mcScale
        : (size ? defaultTemplateMCScale(size) : 'fit'))
      : null;
    return {
      id: String(raw.id || uid('tpl')),
      mode: raw.mode,
      name,
      note: String(raw.note || '').slice(0, 240),
      group: String(raw.group || '').trim().slice(0, 32),
      groupId: typeof raw.groupId === 'string' ? raw.groupId : null,
      pinned: raw.pinned === true,
      payload: { node },
      sourceType: node.type,
      sourceLabel,
      size,
      mcScale,
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now
    };
  }

  function sanitizeTemplateGroups(rawGroups) {
    const groups = [];
    if (!Array.isArray(rawGroups)) return groups;
    const ids = new Set();
    for (const raw of rawGroups) {
      if (!raw || typeof raw !== 'object') continue;
      const id = String(raw.id || '').trim();
      const name = String(raw.name || '').trim().slice(0, 32);
      if (!id || !name || ids.has(id)) continue;
      ids.add(id);
      groups.push({
        id,
        name,
        parentId: raw.parentId ? String(raw.parentId) : null,
        createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString()
      });
    }
    const byId = new Map(groups.map((group) => [group.id, group]));
    for (const group of groups) {
      if (group.parentId === group.id || !byId.has(group.parentId)) group.parentId = null;
    }
    for (const group of groups) {
      const seen = new Set([group.id]);
      let parentId = group.parentId;
      while (parentId) {
        if (seen.has(parentId)) {
          group.parentId = null;
          break;
        }
        seen.add(parentId);
        parentId = byId.get(parentId) ? byId.get(parentId).parentId : null;
      }
    }
    return groups;
  }

  function loadTemplates() {
    templates = [];
    templateGroups = [];
    try {
      const saved = window.localStorage.getItem(TEMPLATE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        const items = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.items) ? parsed.items : [];
        templateGroups = sanitizeTemplateGroups(parsed && parsed.groups);
        const seen = new Set();
        for (const item of items) {
          const template = sanitizeTemplateRecord(item);
          if (!template || seen.has(template.id)) continue;
          seen.add(template.id);
          templates.push(template);
        }
        const rootGroups = new Map();
        for (const group of templateGroups) {
          if (!group.parentId && !rootGroups.has(group.name)) rootGroups.set(group.name, group);
        }
        for (const template of templates) {
          if (template.groupId && findTemplateGroup(template.groupId)) continue;
          template.groupId = null;
          const legacyName = String(template.group || '').trim();
          if (!legacyName) continue;
          let group = rootGroups.get(legacyName);
          if (!group) {
            group = {
              id: uid('grp'),
              name: legacyName.slice(0, 32),
              parentId: null,
              createdAt: new Date().toISOString()
            };
            templateGroups.push(group);
            rootGroups.set(group.name, group);
          }
          template.groupId = group.id;
        }
        for (const template of templates) template.group = '';
      }
    } catch (error) {
      console.warn('Unable to restore custom templates:', error);
    }
  }

  function saveTemplates() {
    try {
      window.localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify({
        version: 2,
        items: templates,
        groups: templateGroups
      }));
      templateStorageWarned = false;
    } catch (error) {
      if (!templateStorageWarned) {
        templateStorageWarned = true;
        toast('模板库保存失败，当前模板仅保留在页面中', 'error', 3200);
      }
    }
  }

  function scheduleTemplateSave() {
    window.clearTimeout(templateMetaTimer);
    templateMetaTimer = window.setTimeout(saveTemplates, 260);
  }

  function templateUniqueName(base, templateMode, excludeId = null) {
    const fallback = templateMode === '3d' ? '3D 模板' : '图形模板';
    let candidate = String(base || fallback).trim().slice(0, 48) || fallback;
    const used = new Set(templates
      .filter((item) => item.mode === templateMode && item.id !== excludeId)
      .map((item) => item.name));
    if (!used.has(candidate)) return candidate;
    let index = 2;
    while (used.has(`${candidate} ${index}`)) index += 1;
    return `${candidate} ${index}`;
  }

  function uniqueDocumentName2D(base) {
    const used = new Set(collectNodes(doc.nodes).map((node) => node.name));
    let candidate = String(base || '图形').trim().slice(0, 48) || '图形';
    if (!used.has(candidate)) return candidate;
    let index = 2;
    while (used.has(`${candidate} ${index}`)) index += 1;
    return `${candidate} ${index}`;
  }

  function uniqueDocumentName3D(base) {
    const used = new Set(collect3DNodes(doc.scene3d.nodes).map((node) => node.name));
    let candidate = String(base || '3D 对象').trim().slice(0, 48) || '3D 对象';
    if (!used.has(candidate)) return candidate;
    let index = 2;
    while (used.has(`${candidate} ${index}`)) index += 1;
    return `${candidate} ${index}`;
  }

  function normalize2DTemplateNode(node) {
    const bounds = nodeWorldBounds(node);
    if (Number.isFinite(bounds.minX) && Number.isFinite(bounds.minY)) {
      node.matrix[4] -= (bounds.minX + bounds.maxX) / 2;
      node.matrix[5] -= (bounds.minY + bounds.maxY) / 2;
    }
    return node;
  }

  function template3DBoxFromOriginals(originals) {
    if (typeof THREE === 'undefined' || !THREE.Box3) return null;
    const box = new THREE.Box3();
    for (const original of originals) {
      const object = threeObjectMap.get(original.id);
      if (object) box.expandByObject(object);
    }
    return box.isEmpty() ? null : box;
  }

  function templateSizeFromBox(box) {
    if (!box || typeof THREE === 'undefined') return null;
    const size = box.getSize(new THREE.Vector3());
    const max = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(max) || max <= 0) return null;
    return {
      x: round(size.x, 4),
      y: round(size.y, 4),
      z: round(size.z, 4),
      max: round(max, 4)
    };
  }

  function normalize3DTemplateNode(node, originals, box = null) {
    if (typeof THREE === 'undefined' || !THREE.Box3) return node;
    const bounds = box || template3DBoxFromOriginals(originals);
    if (bounds) {
      const center = bounds.getCenter(new THREE.Vector3());
      node.position.x -= center.x;
      node.position.z -= center.z;
      node.position.y -= bounds.min.y;
    } else if (node.type !== 'group' && PRIMITIVES_3D[node.type]) {
      node.position.x = 0;
      node.position.z = 0;
      node.position.y = PRIMITIVES_3D[node.type].restHeight;
    }
    return node;
  }

  function capture2DTemplatePayload() {
    const nodes = selectedNodes();
    if (!nodes.length) return null;
    let node;
    if (nodes.length === 1) {
      node = deepClone(nodes[0]);
    } else {
      node = createGroupNode(deepClone(nodes), '组合模板', IDENTITY);
      node.id = uid('g');
    }
    clearTemplateFlags2D(node);
    normalize2DTemplateNode(node);
    return {
      node,
      sourceType: node.type,
      sourceLabel: templateSourceLabel2D(node),
      count: templateShapeCount2D(node)
    };
  }

  function capture3DTemplatePayload() {
    const nodes = selected3DNodes();
    if (!nodes.length) return null;
    let node;
    if (nodes.length === 1) {
      node = deepClone(nodes[0]);
    } else {
      node = createGroup3D(deepClone(nodes), '组合模板', { x: 0, y: 0, z: 0 });
      node.id = uid('g3');
    }
    clearTemplateFlags3D(node);
    if (node.type === 'group') node.mcCellOutline = false;
    const box = template3DBoxFromOriginals(nodes);
    const size = templateSizeFromBox(box);
    normalize3DTemplateNode(node, nodes, box);
    return {
      node,
      sourceType: node.type,
      sourceLabel: templateSourceLabel3D(node),
      count: templateShapeCount3D(node),
      size
    };
  }

  function hasTemplateSelection(templateMode = mode) {
    if (templateMode !== mode) return false;
    if (templateMode === '2d') return selectedNodes().length > 0;
    return !mcMode && selected3DNodes().length > 0;
  }

  function saveSelectionAsTemplate() {
    if (!doc) return;
    if (mcMode) {
      toast('请先退出 MC 再保存 3D 模板', 'default', 2200);
      return;
    }
    const payload = mode === '2d' ? capture2DTemplatePayload() : capture3DTemplatePayload();
    if (!payload) {
      toast(mode === '2d' ? '请先选择一个 2D 图形或组合' : '请先选择一个 3D 对象或组合', 'default', 2400);
      return;
    }
    const now = new Date().toISOString();
    const baseName = payload.node.name || (mode === '2d' ? '图形模板' : '3D 模板');
    const activeGroupId = els.templateModal && !els.templateModal.hidden
      && templateGroupFilter !== 'all'
      && templateGroupFilter !== '__ungrouped__'
      && findTemplateGroup(templateGroupFilter)
      ? templateGroupFilter
      : null;
    const template = {
      id: uid('tpl'),
      mode,
      name: templateUniqueName(baseName, mode),
      note: '',
      group: '',
      groupId: activeGroupId,
      pinned: false,
      payload: { node: payload.node },
      sourceType: payload.sourceType,
      sourceLabel: payload.sourceLabel,
      size: payload.size || null,
      mcScale: payload.size ? defaultTemplateMCScale(payload.size) : null,
      createdAt: now,
      updatedAt: now
    };
    templates.unshift(template);
    saveTemplates();
    renderCustomRail();
    openTemplateModal(template.mode, template.id);
    toast(`已保存「${template.name}」为模板`, 'success', 2200);
  }

  function mergeSelectionAsTemplate() {
    if (mode === '2d') {
      if (selection.length < 2) {
        toast('请先选择多个 2D 图形', 'default', 2200);
        return;
      }
      groupSelection();
      if (selection.length === 1) saveSelectionAsTemplate();
      return;
    }
    if (mode !== '3d' || mcMode) {
      toast(mcMode ? '请先退出 MC 再合并 3D 对象' : '请先进入 3D 模式', 'default', 2200);
      return;
    }
    if (selection3d.length < 2) {
      toast('请先选择多个 3D 对象', 'default', 2200);
      return;
    }
    group3DSelection();
    if (selection3d.length === 1) saveSelectionAsTemplate();
  }

  function apply2DTemplate(template) {
    if (!template || !template.payload || !template.payload.node) return;
    const clone = deepClone(template.payload.node);
    reassignIds(clone);
    clearTemplateFlags2D(clone);
    clone.name = uniqueDocumentName2D(template.name);
    const bounds = nodeWorldBounds(clone);
    const offset = (doc.nodes.length % 5) * 12;
    const targetX = doc.canvas.width / 2 + offset;
    const targetY = doc.canvas.height / 2 + offset;
    clone.matrix[4] += targetX - (bounds.minX + bounds.maxX) / 2;
    clone.matrix[5] += targetY - (bounds.minY + bounds.maxY) / 2;
    activeTool = 'select';
    runChange(() => {
      doc.nodes.push(clone);
      selection = [clone.id];
    });
    toast(`已添加模板「${template.name}」`, 'success', 2000);
  }

  function apply3DTemplate(template) {
    if (!template || !template.payload || !template.payload.node) return;
    const clone = deepClone(template.payload.node);
    reassign3DIds(clone);
    clearTemplateFlags3D(clone);
    clone.name = uniqueDocumentName3D(template.name);
    if (clone.type === 'group') clone.mcCellOutline = false;
    const index = count3DShapes(doc.scene3d.nodes);
    const angle = index * 2.399963;
    const radius = index === 0 ? 0 : Math.min(3.8, 1.4 + index * 0.32);
    clone.position.x += Math.cos(angle) * radius;
    clone.position.z += Math.sin(angle) * radius;
    runChange(() => {
      doc.scene3d.nodes.push(clone);
      selection3d = [clone.id];
      transformMode3D = 'translate';
    });
    if (threeTransform) threeTransform.setMode(transformMode3D);
    update3DTransformUI();
    toast(`已添加模板「${template.name}」`, 'success', 2000);
  }

  function applyTemplate(template) {
    if (!template) return;
    if (mcMode && template.mode === '3d') {
      setMCTemplate(template.id);
      return;
    }
    if (mcMode) setMCMode(false);
    if (mode !== template.mode) {
      setMode(template.mode);
      if (mode !== template.mode) return;
    }
    if (template.mode === '2d') apply2DTemplate(template);
    else apply3DTemplate(template);
  }

  function useTemplateById(id) {
    const template = templates.find((item) => item.id === id);
    if (!template) return;
    hideCustomPopover();
    closeTemplateModal();
    applyTemplate(template);
  }

  function updateTemplateFromSelection(template) {
    if (!template) return;
    if (!hasTemplateSelection(template.mode)) {
      toast(`请先切换到 ${templateModeLabel(template.mode)} 并选择一个图形`, 'default', 2400);
      return;
    }
    const payload = template.mode === '2d' ? capture2DTemplatePayload() : capture3DTemplatePayload();
    if (!payload) {
      toast('当前没有可捕获的图形', 'error', 2200);
      return;
    }
    template.payload = { node: payload.node };
    template.sourceType = payload.sourceType;
    template.sourceLabel = payload.sourceLabel;
    template.size = payload.size || null;
    if (template.mode === '3d') {
      if (!template.size || template.size.max <= 1.0001) {
        template.mcScale = 'original';
      } else if (template.mcScale !== 'original' && template.mcScale !== 'fit') {
        template.mcScale = defaultTemplateMCScale(template.size);
      }
    } else {
      template.mcScale = null;
    }
    template.updatedAt = new Date().toISOString();
    templateThumbCache.delete(template.id);
    saveTemplates();
    renderTemplateList();
    renderTemplateDetail();
    renderCustomRail();
    if (mcMode && mcTemplateId === template.id) updateMCModeUI();
    toast('已用当前选中更新模板图形', 'success', 2000);
  }

  function toggleTemplatePin(template) {
    if (!template) return;
    template.pinned = !template.pinned;
    saveTemplates();
    renderTemplateList();
    renderTemplateDetail();
    renderCustomRail();
  }

  function deleteTemplateById(id) {
    const template = templates.find((item) => item.id === id);
    if (!template) return;
    if (!window.confirm(`删除模板「${template.name}」？`)) return;
    templates = templates.filter((item) => item.id !== id);
    templateThumbCache.delete(id);
    if (activeTemplateId === id) activeTemplateId = null;
    if (mcTemplateId === id) {
      mcTemplateId = null;
      updateMCModeUI();
    }
    saveTemplates();
    ensureActiveTemplate();
    renderTemplateModal();
    renderCustomRail();
    hideCustomPopover();
    toast('模板已删除', 'default', 1800);
  }

  function templateThumb(template) {
    if (!template) return null;
    if (templateThumbCache.has(template.id)) return templateThumbCache.get(template.id);
    let result = null;
    try {
      result = template.mode === '2d' ? templateThumb2D(template) : templateThumb3D(template);
    } catch (error) {
      console.warn('Unable to render template thumbnail:', error);
    }
    templateThumbCache.set(template.id, result || null);
    return result || null;
  }

  function templateThumb2D(template) {
    const node = template.payload.node;
    const bounds = nodeWorldBounds(node);
    const width = Math.max(1, bounds.width);
    const height = Math.max(1, bounds.height);
    const pad = Math.max(4, Math.max(width, height) * 0.08);
    const viewBox = [
      round(bounds.minX - pad, 2),
      round(bounds.minY - pad, 2),
      round(width + pad * 2, 2),
      round(height + pad * 2, 2)
    ].join(' ');
    const markup = renderNodeMarkup(node, false, true);
    if (!markup) return null;
    const clipDefs = renderClipDefs([node]);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">${clipDefs ? `<defs>${clipDefs}</defs>` : ''}${markup}</svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  function ensureTemplateThumbRenderer() {
    if (templateThumbRenderer) return true;
    if (typeof THREE === 'undefined' || !THREE.WebGLRenderer) return false;
    try {
      const renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'low-power'
      });
      renderer.setPixelRatio(1);
      renderer.setSize(192, 144, false);
      renderer.setClearColor(0x000000, 0);
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.toneMapping = THREE.NoToneMapping;
      templateThumbRenderer = renderer;
      return true;
    } catch (error) {
      console.warn('Unable to create template thumbnail renderer:', error);
      return false;
    }
  }

  function templateThumb3D(template) {
    if (!ensureTemplateThumbRenderer()) return null;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8c93a2, 0.92));
    const keyLight = new THREE.DirectionalLight(0xfff3e5, 1.08);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xc9dcff, 0.26);
    fillLight.position.set(-4, 2, -3);
    scene.add(fillLight);
    const clone = deepClone(template.payload.node);
    const object = build3DObject(clone, scene, false);
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) {
      disposeThreeObject(object);
      return null;
    }
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.5);
    const camera = new THREE.PerspectiveCamera(30, 4 / 3, 0.01, 200);
    const direction = new THREE.Vector3(1.05, 0.78, 1.2).normalize();
    camera.position.copy(center).addScaledVector(direction, maxDim * 2.7 + 1.4);
    camera.lookAt(center);
    templateThumbRenderer.render(scene, camera);
    const url = templateThumbRenderer.domElement.toDataURL('image/png');
    scene.remove(object);
    disposeThreeObject(object);
    return url;
  }

  function templateCardThumbMarkup(template, className = '') {
    const thumb = templateThumb(template);
    if (thumb) {
      return `<span class="${className}" style="background-image:url('${escapeAttr(thumb)}')"></span>`;
    }
    return `<span class="${className}"><svg class="icon"><use href="#${templateSourceIcon(template)}"></use></svg></span>`;
  }

  function findTemplateGroup(id) {
    return id ? templateGroups.find((group) => group.id === id) || null : null;
  }

  function templateGroupIdOf(template) {
    return template && findTemplateGroup(template.groupId) ? template.groupId : null;
  }

  function templateGroupName(id) {
    const group = findTemplateGroup(id);
    return group ? group.name : '';
  }

  function templateGroupPathArray(id) {
    const path = [];
    const seen = new Set();
    let group = findTemplateGroup(id);
    while (group && !seen.has(group.id)) {
      seen.add(group.id);
      path.unshift(group);
      group = findTemplateGroup(group.parentId);
    }
    return path;
  }

  function templateGroupPathLabel(id, separator = ' / ') {
    return templateGroupPathArray(id).map((group) => group.name).join(separator);
  }

  function templateGroupDepth(id) {
    return Math.max(0, templateGroupPathArray(id).length - 1);
  }

  function templateGroupChildren(parentId) {
    return templateGroups
      .filter((group) => (group.parentId || null) === (parentId || null))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  }

  function uniqueTemplateGroupName(base, parentId, excludeId = null) {
    const used = new Set(templateGroupChildren(parentId)
      .filter((group) => group.id !== excludeId)
      .map((group) => group.name));
    let candidate = String(base || '分组').trim().slice(0, 32) || '分组';
    if (!used.has(candidate)) return candidate;
    let index = 2;
    while (used.has(`${candidate} ${index}`)) index += 1;
    return `${candidate} ${index}`.slice(0, 32);
  }

  function templateGroupDescendantIds(id) {
    const ids = [id];
    const seen = new Set(ids);
    let cursor = 0;
    while (cursor < ids.length) {
      const current = ids[cursor];
      cursor += 1;
      for (const child of templateGroups) {
        if (child.parentId === current && !seen.has(child.id)) {
          seen.add(child.id);
          ids.push(child.id);
        }
      }
    }
    return ids;
  }

  function templateGroupOptions() {
    const options = [];
    const seen = new Set();
    const walk = (parentId, depth) => {
      for (const group of templateGroupChildren(parentId)) {
        if (seen.has(group.id)) continue;
        seen.add(group.id);
        options.push({
          id: group.id,
          name: group.name,
          depth,
          path: templateGroupPathLabel(group.id)
        });
        walk(group.id, depth + 1);
      }
    };
    walk(null, 0);
    return options;
  }

  function templateGroupDirectCount(id) {
    return templates.filter((template) => templateGroupIdOf(template) === id).length;
  }

  function renderTemplateBatchGroupOptions() {
    if (!els.templateBatchGroupSelect) return;
    const current = els.templateBatchGroupSelect.value;
    els.templateBatchGroupSelect.innerHTML = [
      '<option value="__choose__">选择分组…</option>',
      '<option value="__ungrouped__">未分组</option>',
      ...templateGroupOptions().map((option) => `<option value="${escapeAttr(option.id)}">${'　'.repeat(option.depth)}${escapeHTML(option.path)}</option>`)
    ].join('');
    const valid = current === '__ungrouped__' || findTemplateGroup(current);
    els.templateBatchGroupSelect.value = valid ? current : '__choose__';
  }

  function renderTemplateBatchBar() {
    if (!els.templateBatchBar) return;
    for (const id of [...templateBatchSelection]) {
      if (!templates.some((template) => template.id === id)) templateBatchSelection.delete(id);
    }
    const count = templateBatchSelection.size;
    if (els.templateBatchCount) els.templateBatchCount.textContent = `已选 ${count} 个模板`;
    if (els.templateBatchBtn) {
      els.templateBatchBtn.classList.toggle('is-active', templateBatchMode);
      els.templateBatchBtn.textContent = templateBatchMode ? '退出批量' : '批量分组';
    }
    els.templateBatchBar.hidden = !templateBatchMode;
    if (!templateBatchMode) return;
    renderTemplateBatchGroupOptions();
    if (els.templateBatchApplyBtn) {
      const target = els.templateBatchGroupSelect ? els.templateBatchGroupSelect.value : '__choose__';
      els.templateBatchApplyBtn.disabled = count === 0 || target === '__choose__';
    }
  }

  function setTemplateBatchMode(enabled) {
    templateBatchMode = Boolean(enabled);
    if (!templateBatchMode) templateBatchSelection.clear();
    if (els.templateGrid) els.templateGrid.classList.toggle('is-batch', templateBatchMode);
    renderTemplateList();
    renderTemplateBatchBar();
  }

  function toggleTemplateBatchSelection(id) {
    if (!templateBatchMode || !templates.some((template) => template.id === id)) return;
    if (templateBatchSelection.has(id)) templateBatchSelection.delete(id);
    else templateBatchSelection.add(id);
    const card = els.templateGrid && els.templateGrid.querySelector(`[data-template-card="${id}"]`);
    if (card) card.classList.toggle('is-batch-selected', templateBatchSelection.has(id));
    renderTemplateBatchBar();
  }

  function applyTemplateBatchGroup() {
    if (!templateBatchMode || !els.templateBatchGroupSelect) return;
    const target = els.templateBatchGroupSelect.value;
    if (target === '__choose__') return;
    const groupId = target === '__ungrouped__' ? null : (findTemplateGroup(target) ? target : null);
    if (target !== '__ungrouped__' && !groupId) return;
    const ids = new Set(templateBatchSelection);
    if (!ids.size) {
      toast('请先选择要归组的模板', 'default', 1800);
      return;
    }
    const now = new Date().toISOString();
    for (const template of templates) {
      if (!ids.has(template.id)) continue;
      template.groupId = groupId;
      template.updatedAt = now;
    }
    saveTemplates();
    templateBatchSelection.clear();
    if (els.templateBatchGroupSelect) els.templateBatchGroupSelect.value = '__choose__';
    refreshTemplateGroupViews();
    renderTemplateBatchBar();
    const label = groupId ? templateGroupPathLabel(groupId) : '未分组';
    toast(`已将 ${ids.size} 个模板加入「${label}」`, 'success', 2200);
  }

  function refreshTemplateGroupViews() {
    renderTemplateGroupFilters();
    renderTemplateList();
    renderTemplateDetail();
    renderCustomRail();
    if (templateBatchMode) renderTemplateBatchBar();
    if (customPopoverMode && els.customPopover && !els.customPopover.hidden) {
      renderCustomPopover(customPopoverMode);
    }
  }

  function renderTemplateGroupsTree() {
    if (!els.templateGroupsTree) return;
    const rows = [];
    const walk = (parentId, depth) => {
      for (const group of templateGroupChildren(parentId)) {
        const descendantIds = new Set(templateGroupDescendantIds(group.id));
        const count = templates.filter((template) => descendantIds.has(templateGroupIdOf(template))).length;
        rows.push(`<div class="template-group-row" style="--depth:${depth}" data-template-group-row="${escapeAttr(group.id)}">
          <span class="template-group-row-icon"><svg class="icon"><use href="#i-group"></use></svg></span>
          <span class="template-group-row-name" title="${escapeAttr(templateGroupPathLabel(group.id))}">${escapeHTML(group.name)}</span>
          <span class="template-group-row-count">${count} 个模板</span>
          <span class="template-group-row-actions">
            <button type="button" data-template-group-action="add" data-template-group-id="${escapeAttr(group.id)}">＋子分组</button>
            <button type="button" data-template-group-action="rename" data-template-group-id="${escapeAttr(group.id)}">重命名</button>
            <button type="button" class="is-danger" data-template-group-action="delete" data-template-group-id="${escapeAttr(group.id)}">删除</button>
          </span>
        </div>`);
        walk(group.id, depth + 1);
      }
    };
    walk(null, 0);
    els.templateGroupsTree.innerHTML = rows.length
      ? rows.join('')
      : '<div class="template-groups-empty"><svg class="icon"><use href="#i-group"></use></svg><span>还没有分组。新建根分组后，可在任意分组下继续添加子分组。</span></div>';
  }

  function openTemplateGroupsModal() {
    if (!els.templateGroupsModal) return;
    closeMenus();
    hideCustomPopover();
    renderTemplateGroupsTree();
    els.templateGroupsModal.hidden = false;
    if (els.templateGroupsCloseBtn) els.templateGroupsCloseBtn.focus({ preventScroll: true });
  }

  function closeTemplateGroupsModal() {
    if (!els.templateGroupsModal || els.templateGroupsModal.hidden) return;
    els.templateGroupsModal.hidden = true;
    if (els.templateManageGroupsBtn) els.templateManageGroupsBtn.focus({ preventScroll: true });
  }

  function createTemplateGroup(parentId = null) {
    const parent = parentId ? findTemplateGroup(parentId) : null;
    if (parentId && !parent) return;
    const name = window.prompt(parent ? `在「${parent.name}」下新建子分组` : '新建根分组', '新分组');
    if (name === null) return;
    const clean = String(name).trim().slice(0, 32);
    if (!clean) {
      toast('分组名称不能为空', 'default', 1800);
      return;
    }
    const siblings = templateGroupChildren(parent ? parent.id : null);
    if (siblings.some((group) => group.name === clean)) {
      toast('同一级下已经有同名分组', 'default', 2200);
      return;
    }
    templateGroups.push({
      id: uid('grp'),
      name: clean,
      parentId: parent ? parent.id : null,
      createdAt: new Date().toISOString()
    });
    saveTemplates();
    renderTemplateGroupsTree();
    refreshTemplateGroupViews();
    toast(`已新建分组「${clean}」`, 'success', 1800);
  }

  function renameTemplateGroup(groupId) {
    const group = findTemplateGroup(groupId);
    if (!group) return;
    const name = window.prompt('重命名分组', group.name);
    if (name === null) return;
    const clean = String(name).trim().slice(0, 32);
    if (!clean) {
      toast('分组名称不能为空', 'default', 1800);
      return;
    }
    const siblings = templateGroupChildren(group.parentId);
    if (siblings.some((item) => item.id !== group.id && item.name === clean)) {
      toast('同一级下已经有同名分组', 'default', 2200);
      return;
    }
    group.name = clean;
    saveTemplates();
    renderTemplateGroupsTree();
    refreshTemplateGroupViews();
    toast('分组名称已更新', 'success', 1600);
  }

  function deleteTemplateGroup(groupId) {
    const group = findTemplateGroup(groupId);
    if (!group) return;
    const parentId = group.parentId || null;
    if (!window.confirm(`删除分组「${group.name}」？其中的模板和子分组会移到上一级，根分组中的内容会变为未分组。`)) return;
    templates.forEach((template) => {
      if (template.groupId === group.id) template.groupId = parentId;
    });
    for (const child of templateGroups.filter((item) => item.parentId === group.id)) {
      child.name = uniqueTemplateGroupName(child.name, parentId, child.id);
      child.parentId = parentId;
    }
    templateGroups = templateGroups.filter((item) => item.id !== group.id);
    if (templateGroupFilter === group.id) {
      templateGroupFilter = parentId || 'all';
    }
    saveTemplates();
    renderTemplateGroupsTree();
    refreshTemplateGroupViews();
    toast('分组已删除，内容已移到上一级', 'default', 2000);
  }

  function filteredTemplates() {
    const query = templateQuery.trim().toLowerCase();
    return templates
      .filter((template) => {
        if (templateFilter !== 'all' && template.mode !== templateFilter) return false;
        if (templateGroupFilter !== 'all') {
          const groupId = templateGroupIdOf(template);
          if (templateGroupFilter === '__ungrouped__') {
            if (groupId) return false;
          } else {
            const allowed = new Set(templateGroupDescendantIds(templateGroupFilter));
            if (!groupId || !allowed.has(groupId)) return false;
          }
        }
        if (!query) return true;
        const groupPath = templateGroupPathLabel(templateGroupIdOf(template));
        return `${template.name} ${template.note} ${template.sourceLabel} ${groupPath}`.toLowerCase().includes(query);
      })
      .sort((a, b) => (Number(b.pinned) - Number(a.pinned))
        || (Date.parse(b.updatedAt) - Date.parse(a.updatedAt)));
  }

  function ensureActiveTemplate() {
    const visible = filteredTemplates();
    if (activeTemplateId && visible.some((template) => template.id === activeTemplateId)) return;
    activeTemplateId = visible.length ? visible[0].id : null;
  }

  function templatePinMarkup(template) {
    const thumb = templateThumb(template);
    const thumbMarkup = thumb
      ? `<span class="template-pin-thumb" style="background-image:url('${escapeAttr(thumb)}')"></span>`
      : `<span class="template-pin-thumb"><svg class="icon"><use href="#${templateSourceIcon(template)}"></use></svg></span>`;
    const title = template.note ? `${template.name} · ${template.note}` : `${template.name} · ${template.sourceLabel}`;
    const active = mcMode && template.id === mcTemplateId;
    return `<button type="button" class="tool-btn template-pin${active ? ' is-mc-active' : ''}" data-template-use="${escapeAttr(template.id)}" title="${escapeAttr(title)}">
      ${thumbMarkup}
      <span class="template-pin-label">${escapeHTML(template.name)}</span>
      <svg class="icon template-pin-mark"><use href="#i-pin"></use></svg>
    </button>`;
  }

  function renderCustomRail() {
    for (const templateMode of ['2d', '3d']) {
      const items = templates.filter((template) => template.mode === templateMode);
      const pinned = items
        .filter((template) => template.pinned)
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      const count = els[templateMode === '2d' ? 'customCount2d' : 'customCount3d'];
      const pinnedRoot = els[templateMode === '2d' ? 'customPinned2d' : 'customPinned3d'];
      if (count) {
        count.textContent = String(items.length);
        count.hidden = items.length === 0;
      }
      if (pinnedRoot) {
        pinnedRoot.innerHTML = pinned.map(templatePinMarkup).join('');
      }
    }
    if (els.customRail3d) els.customRail3d.hidden = false;
    if (els.customSep3d) els.customSep3d.hidden = false;
    if (els.customBtn3d) els.customBtn3d.classList.toggle('is-mc-active', mcMode && !!mcTemplateId);
  }

  function renderCustomPopover(templateMode = customPopoverMode) {
    if (!els.customPopover || !templateMode) return;
    const items = templates
      .filter((template) => template.mode === templateMode)
      .sort((a, b) => (Number(b.pinned) - Number(a.pinned))
        || (Date.parse(b.updatedAt) - Date.parse(a.updatedAt)));
    if (els.customPopoverCount) els.customPopoverCount.textContent = String(items.length);
    if (els.customPopoverList) {
      if (!items.length) {
        els.customPopoverList.innerHTML = '<div class="custom-popover-empty">这个模式下还没有自定义模板。<br>选中图形后保存，或打开管理面板新建。</div>';
      } else {
        const itemMarkup = (template) => {
          const thumb = templateThumb(template);
          const thumbMarkup = thumb
            ? `<span class="custom-popover-thumb" style="background-image:url('${escapeAttr(thumb)}')"></span>`
            : `<span class="custom-popover-thumb"><svg class="icon"><use href="#${templateSourceIcon(template)}"></use></svg></span>`;
          const active = mcMode && template.id === mcTemplateId;
          return `<button type="button" class="custom-popover-item${active ? ' is-mc-active' : ''}" data-template-use="${escapeAttr(template.id)}">
            ${thumbMarkup}
            <span class="custom-popover-copy">
              <strong>${escapeHTML(template.name)}</strong>
              <small>${escapeHTML(template.note || template.sourceLabel)}</small>
            </span>
          </button>`;
        };
        const hasGroups = items.some((template) => templateGroupIdOf(template));
        if (!hasGroups) {
          els.customPopoverList.innerHTML = items.map(itemMarkup).join('');
        } else {
          const groups = new Map();
          for (const template of items) {
            const group = templateGroupIdOf(template) || '';
            if (!groups.has(group)) groups.set(group, []);
            groups.get(group).push(template);
          }
          const ids = templateGroupOptions()
            .map((option) => option.id)
            .filter((id) => groups.has(id));
          if (groups.has('')) ids.push('');
          els.customPopoverList.innerHTML = ids.map((groupId) => {
            const groupItems = groups.get(groupId) || [];
            const label = groupId ? templateGroupPathLabel(groupId) : '未分组';
            return `<div class="custom-popover-group-head">${escapeHTML(label)}<span>${groupItems.length}</span></div>${groupItems.map(itemMarkup).join('')}`;
          }).join('');
        }
      }
    }
    if (els.customPopoverFoot) {
      const canSave = hasTemplateSelection(templateMode);
      els.customPopoverFoot.innerHTML = canSave
        ? `<button type="button" class="mini-btn" data-custom-save>存为当前模板</button><small>保存当前选中的 ${templateMode.toUpperCase()} 图形</small>`
        : `<small>选中一个 ${templateMode.toUpperCase()} 图形后即可存为模板</small>`;
    }
  }

  function positionCustomPopover() {
    if (!els.customPopover || els.customPopover.hidden || !customPopoverMode) return;
    const button = customPopoverMode === '2d' ? els.customBtn2d : els.customBtn3d;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const width = els.customPopover.offsetWidth;
    const height = els.customPopover.offsetHeight;
    let left = rect.right + 8;
    if (left + width > window.innerWidth - 10) left = Math.max(8, rect.left - width - 8);
    let top = rect.top;
    if (top + height > window.innerHeight - 10) top = Math.max(8, window.innerHeight - height - 10);
    els.customPopover.style.left = `${Math.round(left)}px`;
    els.customPopover.style.top = `${Math.round(top)}px`;
  }

  function showCustomPopover(templateMode) {
    if (!els.customPopover || els.templateModal.hidden === false) return;
    customPopoverMode = templateMode;
    renderCustomPopover(templateMode);
    els.customPopover.hidden = false;
    window.requestAnimationFrame(positionCustomPopover);
  }

  function hideCustomPopover() {
    window.clearTimeout(customPopoverTimer);
    customPopoverMode = null;
    if (els.customPopover) els.customPopover.hidden = true;
  }

  function scheduleHideCustomPopover() {
    window.clearTimeout(customPopoverTimer);
    customPopoverTimer = window.setTimeout(hideCustomPopover, 150);
  }

  function templateCardMarkup(template) {
    const thumb = templateThumb(template);
    const thumbMarkup = thumb
      ? `<img src="${escapeAttr(thumb)}" alt="">`
      : `<svg class="icon"><use href="#${templateSourceIcon(template)}"></use></svg>`;
    const pin = template.pinned
      ? `<span class="template-card-pin"><svg class="icon"><use href="#i-pin"></use></svg></span>`
      : '';
    const cardSize = template.mode === '3d' ? template3DSize(template) : null;
    const mcScale = cardSize
      ? (cardSize.max > 1.0001 && template.mcScale === 'original' ? '原样' : '1格')
      : null;
    const groupId = templateGroupIdOf(template);
    const groupName = templateGroupName(groupId);
    const groupPath = templateGroupPathLabel(groupId);
    const batchSelected = templateBatchMode && templateBatchSelection.has(template.id);
    return `<button type="button" class="template-card${template.id === activeTemplateId ? ' is-active' : ''}${batchSelected ? ' is-batch-selected' : ''}" data-template-card="${escapeAttr(template.id)}">
      <span class="template-card-check" aria-hidden="true"></span>
      <span class="template-card-thumb">${thumbMarkup}${pin}</span>
      <span class="template-card-copy">
        <strong>${escapeHTML(template.name)}</strong>
        <small>${escapeHTML(template.note || template.sourceLabel)}</small>
      </span>
      <span class="template-card-meta">
        <span class="template-mode-badge${template.mode === '3d' ? ' is-3d' : ''}">${templateModeLabel(template.mode)}</span>
        ${groupName ? `<span class="template-card-group" title="${escapeAttr(groupPath)}">${escapeHTML(groupName)}</span>` : ''}
        <span>${escapeHTML(template.sourceLabel)}</span>
        ${mcScale ? `<span class="template-card-mc">MC ${escapeHTML(mcScale)}</span>` : ''}
      </span>
    </button>`;
  }

  function renderTemplateFilters() {
    if (!els.templateFilters) return;
    for (const button of $$('[data-template-filter]', els.templateFilters)) {
      button.classList.toggle('is-active', button.dataset.templateFilter === templateFilter);
    }
  }

  function renderTemplateGroupFilters() {
    if (!els.templateGroupFilters || !els.templateGroupFilterSelect) return;
    const options = templateGroupOptions();
    if (!templateGroups.length) {
      templateGroupFilter = 'all';
      els.templateGroupFilters.hidden = true;
      els.templateGroupFilterSelect.innerHTML = '';
      return;
    }
    if (templateGroupFilter !== 'all'
      && templateGroupFilter !== '__ungrouped__'
      && !findTemplateGroup(templateGroupFilter)) {
      templateGroupFilter = 'all';
    }
    els.templateGroupFilterSelect.innerHTML = [
      '<option value="all">全部分组</option>',
      ...options.map((option) => `<option value="${escapeAttr(option.id)}">${'　'.repeat(option.depth)}${escapeHTML(option.path)}</option>`),
      '<option value="__ungrouped__">未分组</option>'
    ].join('');
    els.templateGroupFilterSelect.value = templateGroupFilter;
    els.templateGroupFilters.hidden = false;
  }

  function updateTemplateNewState() {
    const canSave = hasTemplateSelection(mode);
    for (const button of [els.templateNewBtn, els.templateEmptyNewBtn]) {
      if (!button) continue;
      button.disabled = !canSave;
      button.title = canSave
        ? '把当前选中图形保存为新模板'
        : (mcMode ? '请退出 MC 后再保存 3D 模板' : '请先在当前模式选择一个图形');
    }
  }

  function renderTemplateList() {
    if (!els.templateGrid) return;
    els.templateGrid.classList.toggle('is-batch', templateBatchMode);
    const filtered = filteredTemplates();
    ensureActiveTemplate();
    const hasGrouped = filtered.some((template) => templateGroupIdOf(template))
      || templateGroupFilter === '__ungrouped__'
      || (templateGroupFilter !== 'all' && templateGroups.length > 0);
    if (!hasGrouped) {
      els.templateGrid.innerHTML = filtered.map(templateCardMarkup).join('');
    } else {
      const groups = new Map();
      for (const template of filtered) {
        const group = templateGroupIdOf(template) || '';
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push(template);
      }
      const sections = [];
      const ordered = templateGroupOptions()
        .map((option) => option.id)
        .filter((id) => groups.has(id));
      if (groups.has('')) ordered.push('');
      for (const group of ordered) {
        const items = groups.get(group) || [];
        if (!items.length) continue;
        const label = group ? templateGroupPathLabel(group) : '未分组';
        sections.push(`<div class="template-group-heading"><span>${escapeHTML(label)}</span><small>${items.length}</small></div>`);
        sections.push(items.map(templateCardMarkup).join(''));
      }
      els.templateGrid.innerHTML = sections.join('');
    }
    els.templateGrid.hidden = filtered.length === 0;
    if (els.templateEmpty) {
      els.templateEmpty.hidden = filtered.length > 0;
      const hasAny = templates.length > 0;
      if (els.templateEmptyTitle) {
        els.templateEmptyTitle.textContent = hasAny ? '没有匹配的模板' : '还没有自定义模板';
      }
      if (els.templateEmptyCopy) {
        els.templateEmptyCopy.textContent = hasAny
          ? '换个关键词，或切换 2D / 3D 类型 / 分组筛选再试。'
          : '在画布或 3D 场景中选中一个图形，点击「存为模板」或「从当前选中新建」。';
      }
      if (els.templateEmptyNewBtn) els.templateEmptyNewBtn.hidden = hasAny;
    }
  }

  function templateDetailMarkup(template) {
    const thumb = templateThumb(template);
    const thumbMarkup = thumb
      ? `<img src="${escapeAttr(thumb)}" alt="">`
      : `<svg class="icon"><use href="#${templateSourceIcon(template)}"></use></svg>`;
    const canUpdate = hasTemplateSelection(template.mode);
    const size = template.mode === '3d' ? template3DSize(template) : null;
    const largeTemplate = !!size && size.max > 1.0001;
    const mcScale = template.mcScale === 'original' ? 'original' : 'fit';
    const applyLabel = mcMode && template.mode === '3d'
      ? '在 MC 中选择'
      : (template.mode === '3d' ? '添加到场景' : '添加到画布');
    const updated = new Date(template.updatedAt);
    const updatedLabel = Number.isNaN(updated.getTime())
      ? ''
      : updated.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `
      <div class="template-detail-preview">${thumbMarkup}</div>
      <div class="template-detail-head">
        <div>
          <h3 data-template-detail-name>${escapeHTML(template.name)}</h3>
          <div class="template-detail-source">${escapeHTML(template.sourceLabel)}</div>
        </div>
        <span class="template-mode-badge${template.mode === '3d' ? ' is-3d' : ''}">${templateModeLabel(template.mode)}</span>
      </div>
      <label class="template-field">名称
        <input type="text" data-template-field="name" value="${escapeAttr(template.name)}" maxlength="48" spellcheck="false">
      </label>
      <label class="template-field">备注
        <textarea data-template-field="note" maxlength="240" placeholder="记录这个模板的用途或特征…">${escapeHTML(template.note)}</textarea>
      </label>
      <label class="template-field">分组
        <select data-template-field="groupId">
          <option value="">未分组</option>
          ${templateGroupOptions().map((option) => `<option value="${escapeAttr(option.id)}"${templateGroupIdOf(template) === option.id ? ' selected' : ''}>${'　'.repeat(option.depth)}${escapeHTML(option.path)}</option>`).join('')}
        </select>
        <small class="template-group-hint">在「管理分组」中新建层级分组</small>
      </label>
      ${template.mode === '3d' ? (largeTemplate ? `
        <div class="template-field">MC 放置大小
          <div class="template-mc-scale" role="group" aria-label="MC 放置大小">
            <button type="button" data-template-mc-scale="original" class="${mcScale === 'original' ? 'is-active' : ''}" aria-pressed="${mcScale === 'original'}">按原样</button>
            <button type="button" data-template-mc-scale="fit" class="${mcScale === 'fit' ? 'is-active' : ''}" aria-pressed="${mcScale === 'fit'}">缩到 1 格</button>
          </div>
          <small class="template-mc-size">原始尺寸 ${formatNumber(size.x, 2)} × ${formatNumber(size.y, 2)} × ${formatNumber(size.z, 2)}</small>
          <small class="template-mc-scale-hint">${mcScale === 'original'
            ? '<b>按原样：</b>MC 中可吸附或绕顶点旋转；旋转以三轴最小坐标顶点块的中心为参照，顶点块保持在放置格内。'
            : '<b>缩到 1 格：</b>MC 中可像单个方块一样吸附与旋转。'}</small>
        </div>` : '<div class="template-mc-scale-note">尺寸已适合 1 个方块，可直接在 MC 中吸附、旋转或放置</div>') : ''}
      <div class="template-detail-actions">
        <button type="button" class="action-btn is-accent" data-template-action="apply"><svg class="icon"><use href="#i-plus"></use></svg>${applyLabel}</button>
        <button type="button" class="action-btn template-pin-toggle${template.pinned ? ' is-accent' : ''}" data-template-action="pin" aria-pressed="${template.pinned}"><svg class="icon"><use href="#i-pin"></use></svg>${template.pinned ? '已固定' : '固定到左侧'}</button>
        <button type="button" class="action-btn" data-template-action="update-shape"${canUpdate ? '' : ' disabled'}><svg class="icon"><use href="#i-rotate"></use></svg>用当前选中更新</button>
        <button type="button" class="action-btn is-danger" data-template-action="delete"><svg class="icon"><use href="#i-trash"></use></svg>删除模板</button>
      </div>
      <div class="template-detail-hint">${canUpdate
        ? '「用当前选中更新」会替换模板的图形与外观，但保留模板名称、备注和固定状态。'
        : `先在 ${templateModeLabel(template.mode)} 模式中选中一个图形，才能更新模板图形。`}</div>
      <div class="template-detail-foot">
        <span>${updatedLabel ? `更新于 ${updatedLabel}` : ''}</span>
        <span>${template.pinned ? '已固定在左侧' : '未固定'}</span>
      </div>`;
  }

  function renderTemplateDetail() {
    if (!els.templateDetail) return;
    ensureActiveTemplate();
    const template = templates.find((item) => item.id === activeTemplateId);
    if (!template) {
      els.templateDetail.innerHTML = `<div class="template-detail-empty">
        <svg class="icon"><use href="#i-template"></use></svg>
        <strong>选择一个模板</strong>
        <p>点击左侧模板卡片查看大图、名称、备注与固定状态。</p>
      </div>`;
      return;
    }
    els.templateDetail.innerHTML = templateDetailMarkup(template);
  }

  function renderTemplateModal() {
    renderTemplateFilters();
    renderTemplateGroupFilters();
    renderTemplateList();
    renderTemplateDetail();
    updateTemplateNewState();
    renderTemplateBatchBar();
    if (els.templateSearch) els.templateSearch.value = templateQuery;
  }

  function openTemplateModal(filterMode = mode, selectedId = null) {
    if (!els.templateModal) return;
    if (!els.shortcutsModal.hidden) closeModal();
    hideCustomPopover();
    templateFilter = filterMode === '2d' || filterMode === '3d' ? filterMode : 'all';
    templateGroupFilter = 'all';
    templateQuery = '';
    templateBatchMode = false;
    templateBatchSelection.clear();
    activeTemplateId = selectedId && templates.some((template) => template.id === selectedId)
      ? selectedId
      : null;
    els.templateModal.hidden = false;
    renderTemplateModal();
  }

  function closeTemplateModal() {
    if (!els.templateModal || els.templateModal.hidden) return;
    if (els.templateGroupsModal && !els.templateGroupsModal.hidden) closeTemplateGroupsModal();
    const template = templates.find((item) => item.id === activeTemplateId);
    if (template && !template.name.trim()) template.name = '自定义模板';
    els.templateModal.hidden = true;
    templateBatchMode = false;
    templateBatchSelection.clear();
    if (els.templateBatchBar) els.templateBatchBar.hidden = true;
    if (els.templateGrid) els.templateGrid.classList.remove('is-batch');
    window.clearTimeout(templateMetaTimer);
    saveTemplates();
    renderCustomRail();
    if (mcMode && mcTemplateId) updateMCModeUI();
  }

  function updateTemplateMeta(field, value) {
    const template = templates.find((item) => item.id === activeTemplateId);
    if (!template) return;
    if (field === 'name') {
      template.name = String(value).slice(0, 48);
    } else if (field === 'note') {
      template.note = String(value).slice(0, 240);
    } else if (field === 'groupId') {
      template.groupId = findTemplateGroup(value) ? value : null;
    }
    template.updatedAt = new Date().toISOString();
    scheduleTemplateSave();
    const detailName = els.templateDetail && els.templateDetail.querySelector('[data-template-detail-name]');
    if (detailName && field === 'name') detailName.textContent = template.name || '未命名模板';
    const card = els.templateGrid && els.templateGrid.querySelector(`[data-template-card="${template.id}"] strong`);
    if (card) card.textContent = template.name || '未命名模板';
  }

  function finalizeTemplateMeta() {
    const template = templates.find((item) => item.id === activeTemplateId);
    if (template && !template.name.trim()) template.name = '自定义模板';
    if (template && template.groupId && !findTemplateGroup(template.groupId)) template.groupId = null;
    window.clearTimeout(templateMetaTimer);
    saveTemplates();
    renderTemplateGroupFilters();
    const previousActive = activeTemplateId;
    renderTemplateList();
    const visible = filteredTemplates();
    const activeVisible = activeTemplateId && visible.some((item) => item.id === activeTemplateId);
    if (activeTemplateId !== previousActive || !activeVisible) renderTemplateDetail();
    renderCustomRail();
  }

  function onTemplateModalClick(event) {
    const card = event.target.closest('[data-template-card]');
    if (card) {
      if (templateBatchMode) {
        toggleTemplateBatchSelection(card.dataset.templateCard);
        return;
      }
      activeTemplateId = card.dataset.templateCard;
      renderTemplateList();
      renderTemplateDetail();
      return;
    }
    if (event.target.closest('#templateBatchBtn')) {
      setTemplateBatchMode(!templateBatchMode);
      return;
    }
    if (event.target.closest('#templateBatchCancelBtn')) {
      setTemplateBatchMode(false);
      return;
    }
    const filter = event.target.closest('[data-template-filter]');
    if (filter) {
      templateFilter = filter.dataset.templateFilter;
      ensureActiveTemplate();
      renderTemplateModal();
      return;
    }

    if (event.target.closest('#templateManageGroupsBtn')) {
      openTemplateGroupsModal();
      return;
    }
    if (event.target.closest('#templateNewBtn') || event.target.closest('#templateEmptyNewBtn')) {
      saveSelectionAsTemplate();
      return;
    }
    if (event.target.closest('#templateCloseBtn') || event.target.closest('#templateDoneBtn')) {
      closeTemplateModal();
      return;
    }
    const scaleButton = event.target.closest('[data-template-mc-scale]');
    if (scaleButton) {
      const template = templates.find((item) => item.id === activeTemplateId);
      if (!template || template.mode !== '3d') return;
      template.mcScale = scaleButton.dataset.templateMcScale === 'original' ? 'original' : 'fit';
      saveTemplates();
      renderTemplateList();
      renderTemplateDetail();
      renderCustomRail();
      if (mcMode && mcTemplateId === template.id) updateMCModeUI();
      return;
    }
    const action = event.target.closest('[data-template-action]');
    if (!action) return;
    const template = templates.find((item) => item.id === activeTemplateId);
    if (!template) return;
    if (action.dataset.templateAction === 'apply') {
      closeTemplateModal();
      applyTemplate(template);
      return;
    }
    if (action.dataset.templateAction === 'pin') {
      toggleTemplatePin(template);
      return;
    }
    if (action.dataset.templateAction === 'update-shape') {
      updateTemplateFromSelection(template);
      return;
    }
    if (action.dataset.templateAction === 'delete') {
      deleteTemplateById(template.id);
    }
  }

  function onTemplateDetailInput(event) {
    const field = event.target.closest('[data-template-field]');
    if (!field) return;
    updateTemplateMeta(field.dataset.templateField, field.value);
  }

  function wireEvents() {
    els.docName.addEventListener('input', () => {
      if (!doc) return;
      doc.name = els.docName.value.slice(0, 48) || '未命名作品';
      scheduleSave();
    });
    els.docName.addEventListener('change', () => {
      if (!doc) return;
      const value = els.docName.value.trim() || '未命名作品';
      if (value === doc.name) return;
      runChange(() => { doc.name = value; });
    });

    els.undoBtn.addEventListener('click', undo);
    els.redoBtn.addEventListener('click', redo);
    els.newBtn.addEventListener('click', newDocument);
    els.shortcutsBtn.addEventListener('click', openModal);
    els.helpRailBtn.addEventListener('click', openModal);
    els.closeShortcuts.addEventListener('click', closeModal);
    if (els.settingsBtn) els.settingsBtn.addEventListener('click', openSettingsModal);
    if (els.settingsRailBtn) els.settingsRailBtn.addEventListener('click', openSettingsModal);
    if (els.settingsCloseBtn) els.settingsCloseBtn.addEventListener('click', closeSettingsModal);
    if (els.settingsDoneBtn) els.settingsDoneBtn.addEventListener('click', closeSettingsModal);
    if (els.settingMcNormalizeToggle) {
      els.settingMcNormalizeToggle.addEventListener('click', () => {
        setMcAutoNormalize(!appSettings.mcAutoNormalize);
      });
    }
    if (els.settingsModal) {
      els.settingsModal.addEventListener('pointerdown', (event) => {
        if (event.target === els.settingsModal) closeSettingsModal();
      });
    }

    for (const [button, templateMode] of [[els.customBtn2d, '2d'], [els.customBtn3d, '3d']]) {
      if (!button) continue;
      button.addEventListener('pointerenter', () => {
        window.clearTimeout(customPopoverTimer);
        showCustomPopover(templateMode);
      });
      button.addEventListener('pointerleave', scheduleHideCustomPopover);
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        hideCustomPopover();
        openTemplateModal(templateMode);
      });
    }
    for (const root of [els.customPinned2d, els.customPinned3d]) {
      if (!root) continue;
      root.addEventListener('click', (event) => {
        const item = event.target.closest('[data-template-use]');
        if (item) useTemplateById(item.dataset.templateUse);
      });
    }
    if (els.customPopover) {
      els.customPopover.addEventListener('pointerenter', () => window.clearTimeout(customPopoverTimer));
      els.customPopover.addEventListener('pointerleave', scheduleHideCustomPopover);
      els.customPopover.addEventListener('click', (event) => {
        const item = event.target.closest('[data-template-use]');
        if (item) {
          useTemplateById(item.dataset.templateUse);
          return;
        }
        if (event.target.closest('[data-custom-save]')) {
          saveSelectionAsTemplate();
          return;
        }
        if (event.target.closest('#customPopoverManage')) {
          const openMode = customPopoverMode || mode;
          openTemplateModal(openMode);
        }
      });
    }
    if (els.templateModal) {
      els.templateModal.addEventListener('click', onTemplateModalClick);
      els.templateModal.addEventListener('pointerdown', (event) => {
        if (event.target === els.templateModal) closeTemplateModal();
      });
      if (els.templateSearch) {
        els.templateSearch.addEventListener('input', () => {
          templateQuery = els.templateSearch.value;
          ensureActiveTemplate();
          renderTemplateList();
          renderTemplateDetail();
        });
      }
      if (els.templateDetail) {
        els.templateDetail.addEventListener('input', onTemplateDetailInput);
        els.templateDetail.addEventListener('change', (event) => {
          const field = event.target.closest('[data-template-field]');
          if (!field) return;
          if (field.dataset.templateField === 'groupId') updateTemplateMeta('groupId', field.value);
          finalizeTemplateMeta();
        });
        els.templateDetail.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' && event.target.matches('input[data-template-field]')) {
            event.preventDefault();
            event.target.blur();
          }
        });
      }
      if (els.templateGroupFilterSelect) {
        els.templateGroupFilterSelect.addEventListener('change', () => {
          templateGroupFilter = els.templateGroupFilterSelect.value || 'all';
          ensureActiveTemplate();
          renderTemplateModal();
        });
      }
      if (els.templateBatchGroupSelect) {
        els.templateBatchGroupSelect.addEventListener('change', () => {
          if (!els.templateBatchApplyBtn) return;
          const target = els.templateBatchGroupSelect.value;
          els.templateBatchApplyBtn.disabled = templateBatchSelection.size === 0 || target === '__choose__';
        });
      }
      if (els.templateBatchApplyBtn) {
        els.templateBatchApplyBtn.addEventListener('click', applyTemplateBatchGroup);
      }
    }
    if (els.templateGroupsModal) {
      els.templateGroupsModal.addEventListener('pointerdown', (event) => {
        if (event.target === els.templateGroupsModal) closeTemplateGroupsModal();
      });
      if (els.templateGroupsCloseBtn) els.templateGroupsCloseBtn.addEventListener('click', closeTemplateGroupsModal);
      if (els.templateGroupsDoneBtn) els.templateGroupsDoneBtn.addEventListener('click', closeTemplateGroupsModal);
      if (els.templateGroupsNewRootBtn) els.templateGroupsNewRootBtn.addEventListener('click', () => createTemplateGroup(null));
      if (els.templateGroupsTree) {
        els.templateGroupsTree.addEventListener('click', (event) => {
          const action = event.target.closest('[data-template-group-action]');
          if (!action) return;
          const groupId = action.dataset.templateGroupId;
          if (action.dataset.templateGroupAction === 'add') createTemplateGroup(groupId);
          else if (action.dataset.templateGroupAction === 'rename') renameTemplateGroup(groupId);
          else if (action.dataset.templateGroupAction === 'delete') deleteTemplateGroup(groupId);
        });
      }
    }
    window.addEventListener('scroll', (event) => {
      if (els.customPopover && event.target instanceof Node && els.customPopover.contains(event.target)) return;
      hideCustomPopover();
    }, true);
    window.addEventListener('resize', hideCustomPopover);
    els.shortcutsModal.addEventListener('pointerdown', (event) => {
      if (event.target === els.shortcutsModal) closeModal();
    });
    els.modalExampleBtn.addEventListener('click', loadExampleForMode);
    els.exampleBtn.addEventListener('click', loadExampleForMode);
    els.emptyExampleBtn.addEventListener('click', loadExample);
    els.threeExampleBtn.addEventListener('click', load3DExample);
    for (const button of els.modeButtons) {
      button.addEventListener('click', () => {
        if (!button.disabled) setMode(button.dataset.mode);
      });
    }
    for (const button of els.add3dButtons) {
      button.addEventListener('click', () => add3DObject(button.dataset.add3d));
    }
    for (const button of els.threeTransformButtons) {
      button.addEventListener('click', () => setTransformMode3D(button.dataset.transformMode));
    }
    els.threeSnapBtn.addEventListener('click', () => setSnap3D(!snap3D));
    if (els.threeBoxSelectBtn) {
      els.threeBoxSelectBtn.addEventListener('click', () => set3DBoxSelectMode(!boxSelect3D));
    }
    if (els.threeFreeOrbitBtn) {
      els.threeFreeOrbitBtn.addEventListener('click', () => setFreeOrbit3D(!freeOrbit3D));
    }
    els.threeFrameBtn.addEventListener('click', () => focus3DSelection());
    els.threeResetBtn.addEventListener('click', () => reset3DView());
    if (els.mcModeBtn) els.mcModeBtn.addEventListener('click', () => setMCMode(!mcMode));
    if (els.mcClearBtn) els.mcClearBtn.addEventListener('click', () => setMCBlockType(null));
    if (els.mcCustomSettingsBtn) {
      els.mcCustomSettingsBtn.addEventListener('click', () => {
        const template = getMCTemplate();
        if (template) openTemplateModal('3d', template.id);
      });
    }
    for (const button of els.mcModeOptions) {
      button.addEventListener('click', () => setMCPlacementMode(button.dataset.mcMode));
    }
    for (const button of els.mcRotateButtons) {
      button.addEventListener('click', () => rotateMCPending(button.dataset.mcRotate));
    }
    if (els.mcRotateReset) els.mcRotateReset.addEventListener('click', resetMCRotation);
    if (els.mcBatchToggle) {
      els.mcBatchToggle.addEventListener('click', () => {
        if (!mcMode) return;
        mcBatchMode = !mcBatchMode;
        if (!mcBatchMode) {
          mcBatchReplace = false;
          clearMCBatchStart();
        }
        updateMCModeUI();
      });
    }
    if (els.mcBatchReplaceToggle) {
      els.mcBatchReplaceToggle.addEventListener('click', () => {
        if (!mcMode || !mcBatchMode) return;
        mcBatchReplace = !mcBatchReplace;
        updateMCModeUI();
      });
    }

    els.importBtn.addEventListener('click', () => els.fileInput.click());
    els.fileInput.addEventListener('change', async () => {
      const file = els.fileInput.files && els.fileInput.files[0];
      els.fileInput.value = '';
      await importFile(file);
    });

    els.exportBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      setExportMenu(els.exportMenu.hidden);
    });
    els.exportMenu.addEventListener('click', (event) => {
      const item = event.target.closest('[data-export]');
      if (item) handleExport(item.dataset.export);
    });

    document.addEventListener('pointerdown', (event) => {
      if (!els.exportMenu.hidden && !event.target.closest('.menu-anchor')) setExportMenu(false);
      if (!els.contextMenu.hidden && !event.target.closest('#contextMenu')) closeContextMenu();
    });

    for (const button of els.toolButtons) {
      button.addEventListener('click', () => setTool(button.dataset.tool));
    }
    for (const button of els.quickShapes) {
      button.addEventListener('click', () => addShape(button.dataset.quick));
    }

    for (const button of els.zoomButtons) {
      button.addEventListener('click', () => {
        if (button.dataset.zoom === 'in') setZoomAtCenter(zoom * 1.2);
        else setZoomAtCenter(zoom / 1.2);
      });
    }
    els.zoomValue.addEventListener('click', () => {
      const rect = els.canvasSurface.getBoundingClientRect();
      zoomAround(1, rect.left + rect.width / 2, rect.top + rect.height / 2);
    });
    els.zoomFit.addEventListener('click', () => fitView());

    els.canvasSurface.addEventListener('pointerdown', onCanvasPointerDown);
    if (els.borderCropApplyBtn) els.borderCropApplyBtn.addEventListener('click', applyBorderCrop);
    if (els.borderCropCancelBtn) els.borderCropCancelBtn.addEventListener('click', cancelBorderCrop);
    els.canvasSurface.addEventListener('wheel', onWheel, { passive: false });
    els.canvasSurface.addEventListener('contextmenu', onContextMenu);
    els.canvasSurface.addEventListener('dblclick', (event) => {
      if (mode === '3d' || activeTool !== 'select') return;
      if (event.target.closest('[data-node-id]')) return;
      if (event.target.closest('.canvas-floating, .empty-card')) return;
      fitView();
    });
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', (event) => {
      if (drag && event.pointerId === drag.pointerId) cancelActiveGesture();
    });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    els.inspectorScroll.addEventListener('change', onInspectorChange);
    els.inspectorScroll.addEventListener('input', onInspectorInput);
    els.inspectorScroll.addEventListener('click', onInspectorClick);
    els.inspectorScroll.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target.matches('input')) {
        event.target.blur();
      }
    });

    els.layersList.addEventListener('click', onLayersClick);
    els.layersList.addEventListener('dblclick', onLayersDoubleClick);
    els.layersList.addEventListener('dragstart', onLayerDragStart);
    els.layersList.addEventListener('dragover', onLayerDragOver);
    els.layersList.addEventListener('drop', onLayerDrop);
    els.layersList.addEventListener('dragend', onLayerDragEnd);
    els.layersList.addEventListener('dragleave', (event) => {
      if (!els.layersList.contains(event.relatedTarget)) clearLayerDropMarkers();
    });
    els.cleanEmptyBtn.addEventListener('click', () => {
      if (mode === '3d') tidy3DScene();
      else tidyLayers();
    });

    els.contextMenu.addEventListener('click', onContextMenuClick);
    els.contextMenu.addEventListener('contextmenu', (event) => event.preventDefault());
    if (els.cropMenuBtn) {
      els.cropMenuBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        setCropMenu(els.cropMenu.hidden);
      });
    }
    if (els.cropMenu) {
      els.cropMenu.addEventListener('click', (event) => {
        const item = event.target.closest('[data-crop-mode]');
        if (!item) return;
        const tool = item.dataset.cropMode;
        setCropMenu(false);
        setTool(tool);
      });
      window.addEventListener('pointerdown', (event) => {
        if (els.cropMenu.hidden) return;
        if (els.cropMenu.contains(event.target) || els.cropMenuBtn.contains(event.target)) return;
        setCropMenu(false);
      });
      window.addEventListener('resize', () => setCropMenu(false));
      window.addEventListener('scroll', () => setCropMenu(false), true);
    }

    window.addEventListener('dragenter', (event) => {
      if (event.dataTransfer && Array.from(event.dataTransfer.types || []).includes('Files')) {
        event.preventDefault();
        els.dropOverlay.hidden = false;
      }
    });
    window.addEventListener('dragover', (event) => {
      if (event.dataTransfer && Array.from(event.dataTransfer.types || []).includes('Files')) {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
        els.dropOverlay.hidden = false;
      }
    });
    window.addEventListener('dragleave', (event) => {
      if (!event.relatedTarget) els.dropOverlay.hidden = true;
    });
    window.addEventListener('drop', async (event) => {
      if (event.dataTransfer && Array.from(event.dataTransfer.types || []).includes('Files')) {
        event.preventDefault();
        els.dropOverlay.hidden = true;
        const file = event.dataTransfer.files && event.dataTransfer.files[0];
        await importFile(file);
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (!initialized) return;
        updateSelectionOverlay();
        if (threeInitialized) resizeThree();
      });
      resizeObserver.observe(els.canvasShell);
    }
    window.addEventListener('resize', () => {
      if (!initialized) return;
      updateSelectionOverlay();
      updateArtboardBadge();
      if (threeInitialized) resizeThree();
    });

    window.addEventListener('beforeunload', () => {
      if (!doc) return;
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...doc, savedAt: new Date().toISOString() }));
        window.localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify({ version: 1, items: templates }));
      } catch (error) {
        // Ignore storage failures on unload.
      }
    });
  }

  function init() {
    loadInitialDocument();
    loadTemplates();
    loadSettings();
    wireEvents();
    renderAll();
    renderCustomRail();
    initialized = true;
    const preferredMode = readModePreference();
    requestAnimationFrame(() => {
      fitView();
      if (preferredMode === '3d') setMode('3d');
      updateChrome();
    });
  }

  window.ShapeCraft = Object.freeze({
    version: APP_VERSION,
    getDocument: () => (doc ? deepClone(doc) : null),
    getSelection: () => [...selection],
    getSelection3D: () => [...selection3d],
    getMode: () => mode,
    getScene3D: () => (doc ? deepClone(doc.scene3d) : null),
    getSettings: () => ({ ...appSettings }),
    exportSVG: () => (doc ? buildExportSVG() : ''),
    fitView,
    fit3DView
  });

  init();
})();
