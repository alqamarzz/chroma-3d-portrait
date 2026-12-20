import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { CARD_CONFIG, PORTRAIT_ASSETS } from '../config';
import { damp, easeOutCubic } from '../hooks/useAnimation';
import { useMouseParallax } from '../hooks/useMouseParallax';
import { lenticularFragmentShader, lenticularVertexShader } from '../shaders/lenticularShader';
import { shadowFragmentShader, shadowVertexShader } from '../shaders/shadowShader';

interface PortraitCardProps {
  reducedMotion: boolean;
  onReady: () => void;
  onFaceChange?: (faceIndex: number) => void;
  onError?: (message: string) => void;
}

const FACE_POSITIONS = [-1.0, 0.0, 1.0] as const;

/** Creates a centered extruded rounded-rectangle slab with smooth beveled edges. */
function createRoundedCardGeometry(
  width: number,
  height: number,
  depth: number,
  radius: number,
  bevelThickness: number,
  bevelSize: number
): THREE.ExtrudeGeometry {
  const hw = width * 0.5 - bevelSize;
  const hh = height * 0.5 - bevelSize;
  const r = Math.min(radius, hw, hh);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 6,
    curveSegments: 24,
  });

  geometry.translate(0, 0, -depth * 0.5);
  geometry.computeVertexNormals();
  return geometry;
}

export function PortraitCard({ reducedMotion, onReady, onFaceChange, onError }: PortraitCardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useMouseParallax();
  const reducedMotionRef = useRef(reducedMotion);
  const onReadyRef = useRef(onReady);
  const onFaceChangeRef = useRef(onFaceChange);
  const onErrorRef = useRef(onError);
  const triggerCycleRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    onReadyRef.current = onReady;
    onFaceChangeRef.current = onFaceChange;
    onErrorRef.current = onError;
  }, [onReady, onFaceChange, onError]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      onErrorRef.current?.('WebGL is unavailable in this browser.');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    // 42° FOV matches the dramatic 3D trapezoid perspective when circling the cursor
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 45);

    const cardGeometry = createRoundedCardGeometry(
      CARD_CONFIG.width,
      CARD_CONFIG.height,
      CARD_CONFIG.depth,
      CARD_CONFIG.cornerRadius,
      CARD_CONFIG.bevelThickness,
      CARD_CONFIG.bevelSize
    );

    const placeholderTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    placeholderTex.needsUpdate = true;

    const cardMaterial = new THREE.ShaderMaterial({
      vertexShader: lenticularVertexShader,
      fragmentShader: lenticularFragmentShader,
      uniforms: {
        uFrontTex: { value: placeholderTex },
        uMiddleTex: { value: placeholderTex },
        uBackTex: { value: placeholderTex },
        uFrontAspect: { value: 0.75 },
        uMiddleAspect: { value: 0.75 },
        uBackAspect: { value: 0.75 },
        uCardSize: { value: new THREE.Vector2(CARD_CONFIG.width, CARD_CONFIG.height) },
        uTime: { value: 0 },
        uRibCount: { value: CARD_CONFIG.ribCount },
        uMixPos: { value: -1.0 },
        uTiltY: { value: 0 },
        uTiltX: { value: 0 },
        uVelocity: { value: 0 },
        uHover: { value: 0 },
        uGlitch: { value: 0 },
        uIntro: { value: 0 },
        uReducedMotion: { value: reducedMotionRef.current ? 1 : 0 },
      },
    });

    const cardMesh = new THREE.Mesh(cardGeometry, cardMaterial);
    scene.add(cardMesh);

    // Dual-layer realistic gallery shadow behind the floating acrylic card
    // (soft broad ambient penumbra + tighter rounded-rect umbra core)
    const ambientShadowGeometry = new THREE.PlaneGeometry(CARD_CONFIG.width * 1.92, CARD_CONFIG.height * 1.72);
    const ambientShadowMaterial = new THREE.ShaderMaterial({
      vertexShader: shadowVertexShader,
      fragmentShader: shadowFragmentShader,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uOpacity: { value: 0.16 },
        uSoftness: { value: 0.62 },
        uCornerRadius: { value: 0.08 },
        uHalfSize: { value: new THREE.Vector2(0.36, 0.42) },
      },
    });
    const ambientShadowMesh = new THREE.Mesh(ambientShadowGeometry, ambientShadowMaterial);
    ambientShadowMesh.position.set(0.14, -0.22, -0.82);
    scene.add(ambientShadowMesh);

    const coreShadowGeometry = new THREE.PlaneGeometry(CARD_CONFIG.width * 1.48, CARD_CONFIG.height * 1.38);
    const coreShadowMaterial = new THREE.ShaderMaterial({
      vertexShader: shadowVertexShader,
      fragmentShader: shadowFragmentShader,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uOpacity: { value: 0.19 },
        uSoftness: { value: 0.36 },
        uCornerRadius: { value: 0.075 },
        uHalfSize: { value: new THREE.Vector2(0.52, 0.56) },
      },
    });
    const coreShadowMesh = new THREE.Mesh(coreShadowGeometry, coreShadowMaterial);
    coreShadowMesh.position.set(0.08, -0.14, -0.52);
    scene.add(coreShadowMesh);

    // -----------------------------------------------------------------------
    // Load all 3 distinct portrait textures from public/images/
    // -----------------------------------------------------------------------
    const loader = new THREE.TextureLoader();
    let loadedCount = 0;
    let disposed = false;
    const loadedTextures: THREE.Texture[] = [];
    let introStartMs = -1;

    const configureTexture = (tex: THREE.Texture) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
    };

    const loadSlot = (
      url: string,
      texUniform: 'uFrontTex' | 'uMiddleTex' | 'uBackTex',
      aspectUniform: 'uFrontAspect' | 'uMiddleAspect' | 'uBackAspect'
    ) => {
      loader.load(
        url,
        (tex) => {
          if (disposed) {
            tex.dispose();
            return;
          }
          configureTexture(tex);
          loadedTextures.push(tex);
          cardMaterial.uniforms[texUniform].value = tex;
          if (tex.image?.width && tex.image?.height) {
            cardMaterial.uniforms[aspectUniform].value = tex.image.width / tex.image.height;
          }
          loadedCount += 1;
          if (loadedCount === 3) {
            introStartMs = performance.now();
            onReadyRef.current();
          }
        },
        undefined,
        () => {
          if (!disposed) onErrorRef.current?.(`Could not load ${url}`);
        }
      );
    };

    loadSlot(PORTRAIT_ASSETS.front, 'uFrontTex', 'uFrontAspect');
    loadSlot(PORTRAIT_ASSETS.middle, 'uMiddleTex', 'uMiddleAspect');
    loadSlot(PORTRAIT_ASSETS.back, 'uBackTex', 'uBackAspect');

    // -----------------------------------------------------------------------
    // Responsive Camera Framing
    // -----------------------------------------------------------------------
    const updateSize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const aspect = w / h;

      renderer.setSize(w, h, false);
      camera.aspect = aspect;

      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      const tanHalfFov = Math.tan(fovRad * 0.5);

      // Keep comfortable headroom so steep 3D circling tilts never clip viewport edges
      const distForHeight = CARD_CONFIG.height / (2 * tanHalfFov * 0.72);
      const distForWidth = CARD_CONFIG.width / (2 * tanHalfFov * aspect * 0.70);
      camera.position.z = Math.max(5.2, distForHeight, distForWidth);
      camera.updateProjectionMatrix();
    };

    updateSize();
    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(container);

    // -----------------------------------------------------------------------
    // Raycasting for accurate card hover & click detection
    // -----------------------------------------------------------------------
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(99, 99);
    let pointerDownPos = { x: 0, y: 0 };

    const animState = {
      rotX: 0.05,
      rotY: -0.45,
      rotZ: 0.0,
      posX: 0,
      posY: 0,
      scale: 0.94,
      hover: 0,
      mixPos: -1.0,
      velocity: 0,
      glitch: 0,
      /** Manual face index cycled on click: 0 = Front, 1 = Middle, 2 = Back */
      manualFaceIndex: 0,
      manualPos: -1.0,
      manualHoldTimer: 0,
      manualKickY: 0,
      flipBurstTimer: 0,
      flipBurstDuration: 0.96,
      lastReportedFace: 0,
      idleTime: 0,
      prevRotY: -0.45,
      prevRotX: 0.05,
      prevMixPos: -1.0,
    };

    const triggerCycle = () => {
      // Determine current closest face and advance smoothly to the next of the 3 faces
      let currentFace = 1;
      if (animState.mixPos < -0.45) currentFace = 0;
      else if (animState.mixPos > 0.45) currentFace = 2;

      const nextFace = (currentFace + 1) % 3;
      animState.manualFaceIndex = nextFace;
      animState.manualHoldTimer = 4.6;
      animState.flipBurstTimer = animState.flipBurstDuration;
      // Graceful physical rotational impulse toward the newly selected face
      animState.manualKickY = nextFace === 0 ? -0.42 : nextFace === 2 ? 0.42 : (currentFace === 0 ? 0.28 : -0.28);
      onFaceChangeRef.current?.(nextFace);
    };
    triggerCycleRef.current = triggerCycle;

    const testCardHit = (clientX: number, clientY: number): boolean => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return false;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(cardMesh, false);
      return hits.length > 0;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const hit = testCardHit(e.clientX, e.clientY);
      pointerRef.current.isHoveringCard = hit;
      renderer.domElement.style.cursor = hit ? 'pointer' : 'default';
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (Math.hypot(dx, dy) < 10 && testCardHit(e.clientX, e.clientY)) {
        triggerCycle();
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove, { passive: true });
    renderer.domElement.addEventListener('pointerdown', onPointerDown, { passive: true });
    renderer.domElement.addEventListener('pointerup', onPointerUp, { passive: true });

    // -----------------------------------------------------------------------
    // Main 60 FPS Animation Loop
    // -----------------------------------------------------------------------
    let rafId = 0;
    let lastMs = performance.now();

    const animate = (nowMs: number) => {
      rafId = requestAnimationFrame(animate);

      const dt = Math.min((nowMs - lastMs) * 0.001, 0.05);
      lastMs = nowMs;

      const reduced = reducedMotionRef.current;
      const ptr = pointerRef.current;

      animState.idleTime += dt * (reduced ? 0.22 : 1.0);
      const t = animState.idleTime;

      let intro = 1;
      if (introStartMs < 0) {
        intro = 0;
      } else {
        const elapsed = (nowMs - introStartMs) * 0.001;
        intro = easeOutCubic(elapsed / 1.15);
      }

      // Immediately release click hold if the user actively circles/moves the cursor
      const moveAmt = ptr.moveDelta;
      ptr.moveDelta = 0;
      if (moveAmt > 0.045 && animState.flipBurstTimer <= 0.15) {
        animState.manualHoldTimer = Math.min(animState.manualHoldTimer, 0.15);
      }

      const sinceMove = ptr.lastMoveTime > 0 ? nowMs - ptr.lastMoveTime : 99999;
      const isInteractive = sinceMove < 2200 || ptr.isHoveringCard || ptr.isDragging;
      ptr.activeWeight = damp(ptr.activeWeight, isInteractive ? 1 : 0, isInteractive ? 9.5 : 1.5, dt);
      ptr.currentX = damp(ptr.currentX, isInteractive ? ptr.targetX : 0, 9.0, dt);
      ptr.currentY = damp(ptr.currentY, isInteractive ? ptr.targetY : 0, 9.0, dt);

      const hoverTarget = ptr.isHoveringCard ? 1 : 0;
      animState.hover = damp(animState.hover, hoverTarget, 7.0, dt);

      // Glitch burst envelope on click transitions
      let burstEnv = 0;
      if (animState.flipBurstTimer > 0) {
        animState.flipBurstTimer = Math.max(0, animState.flipBurstTimer - dt);
        const progress = 1 - animState.flipBurstTimer / animState.flipBurstDuration;
        burstEnv = Math.sin(Math.min(progress * 3.8, Math.PI * 0.5)) * Math.pow(1 - progress, 1.85);
      }
      animState.glitch = damp(animState.glitch, burstEnv, 14.0, dt);
      animState.manualKickY = damp(animState.manualKickY, 0, 4.2, dt);

      // ---------------------------------------------------------------------
      // Idle Orbital 3D Motion (circles naturally like reference video!)
      // ---------------------------------------------------------------------
      const autoRotY = reduced ? Math.sin(t * 0.35) * 0.22 : Math.sin(t * 0.82) * 0.86;
      const autoRotX = reduced
        ? Math.sin(t * 0.28) * 0.06
        : Math.cos(t * 0.62) * 0.34 + Math.sin(t * 1.13) * 0.12;
      const autoRotZ = reduced ? 0 : Math.sin(t * 0.48 + 0.4) * 0.085;
      const autoPosY = reduced ? 0 : Math.sin(t * 0.85) * 0.065;

      // ---------------------------------------------------------------------
      // Full 360° Circling Cursor 3D Tilt (matches steep perspective in ref!)
      // ---------------------------------------------------------------------
      const maxTiltY = reduced ? 0.38 : 0.96; // ~±55°
      const maxTiltX = reduced ? 0.24 : 0.72; // ~±41°
      const userRotY = ptr.currentX * maxTiltY;
      const userRotX = ptr.currentY * maxTiltX;
      // Dynamic gimbal Z-roll gives an authentic physical floating feel when circling
      const userRotZ = -ptr.currentX * 0.07 - ptr.currentX * ptr.currentY * 0.16;
      const userPosX = ptr.currentX * 0.14;
      const userPosY = -ptr.currentY * 0.12;

      const w = ptr.activeWeight;
      const targetRotY = THREE.MathUtils.lerp(autoRotY, userRotY, w) + animState.manualKickY;
      const targetRotX = THREE.MathUtils.lerp(autoRotX, userRotX, w);
      const targetRotZ = THREE.MathUtils.lerp(autoRotZ, userRotZ, w);
      const targetPosX = THREE.MathUtils.lerp(0, userPosX, w);
      const targetPosY = THREE.MathUtils.lerp(autoPosY, userPosY + autoPosY * 0.25, w);

      const introRotY = (1 - intro) * -0.58;
      const introRotX = (1 - intro) * 0.18;
      const introScale = THREE.MathUtils.lerp(0.88, 1.0, intro);

      // Snappy responsive follow (lambda 8.5) so circling cursor feels instantaneous
      animState.rotY = damp(animState.rotY, targetRotY + introRotY, 8.5, dt);
      animState.rotX = damp(animState.rotX, targetRotX + introRotX, 8.5, dt);
      animState.rotZ = damp(animState.rotZ, targetRotZ, 7.5, dt);
      animState.posX = damp(animState.posX, targetPosX, 7.0, dt);
      animState.posY = damp(animState.posY, targetPosY - (1 - intro) * 0.12, 7.0, dt);

      const targetScale = introScale * (1.0 + animState.hover * 0.032 + animState.glitch * 0.016);
      animState.scale = damp(animState.scale, targetScale, 6.5, dt);

      cardMesh.rotation.set(animState.rotX, animState.rotY, animState.rotZ);
      cardMesh.position.set(animState.posX, animState.posY, 0);
      cardMesh.scale.setScalar(animState.scale);

      // ---------------------------------------------------------------------
      // 3-Face Lenticular Switching: -1 (Face 1) <-> 0 (Middle) <-> +1 (Face 3)
      // ---------------------------------------------------------------------
      if (animState.manualHoldTimer > 0) {
        animState.manualHoldTimer = Math.max(0, animState.manualHoldTimer - dt);
      }

      // Smoothly map Y angle across all 3 faces with a silky S-curve easing
      const linearAngle = THREE.MathUtils.clamp(animState.rotY / 0.66, -1.0, 1.0);
      const angleNormalized = Math.sin(linearAngle * Math.PI * 0.5) * 0.45 + linearAngle * 0.55;
      const manualTargetPos = FACE_POSITIONS[animState.manualFaceIndex];
      animState.manualPos = damp(animState.manualPos, manualTargetPos, 4.6, dt);

      const holdWeight = Math.min(1.0, animState.manualHoldTimer / 1.15);
      const targetMixPos = THREE.MathUtils.clamp(
        THREE.MathUtils.lerp(angleNormalized, animState.manualPos, holdWeight),
        -1.0,
        1.0
      );
      // Liquid-smooth damping eliminates abrupt jumps while staying responsive to hovering
      animState.mixPos = damp(animState.mixPos, targetMixPos, 4.4, dt);

      // Combined 3D angular velocity drives subtle chromatic dispersion & motion blur
      const angVelY = Math.abs(animState.rotY - animState.prevRotY) / Math.max(dt, 0.008);
      const angVelX = Math.abs(animState.rotX - animState.prevRotX) / Math.max(dt, 0.008);
      const mixVel = Math.abs(animState.mixPos - animState.prevMixPos) / Math.max(dt, 0.008);
      animState.prevRotY = animState.rotY;
      animState.prevRotX = animState.rotX;
      animState.prevMixPos = animState.mixPos;
      const rawVel = THREE.MathUtils.clamp((angVelY + angVelX * 0.65) * 0.28 + mixVel * 0.14, 0, 1);
      animState.velocity = damp(animState.velocity, rawVel, 6.2, dt);

      // Dual-layer physically grounded gallery shadow tracks full 3D card tilt & hover lift
      const absY = Math.min(1, Math.abs(animState.rotY));
      const absX = Math.min(1, Math.abs(animState.rotX));
      const tiltMag = Math.min(1, Math.hypot(animState.rotY, animState.rotX) * 0.78);
      const hoverLift = animState.hover * 0.08;

      ambientShadowMesh.position.x = animState.posX + 0.14 - Math.sin(animState.rotY) * 0.56;
      ambientShadowMesh.position.y = animState.posY - 0.24 - Math.sin(animState.rotX) * 0.30 - hoverLift * 0.7;
      ambientShadowMesh.scale.set(
        THREE.MathUtils.lerp(1.04, 0.72, absY) * (animState.scale + hoverLift * 0.55),
        THREE.MathUtils.lerp(1.03, 0.76, absX) * (animState.scale + hoverLift * 0.55),
        1
      );
      ambientShadowMesh.rotation.set(animState.rotX * 0.28, animState.rotY * 0.22, animState.rotZ * 0.65);
      ambientShadowMaterial.uniforms.uOpacity.value =
        THREE.MathUtils.lerp(0.08, 0.19, intro) * (1.0 - tiltMag * 0.18 + animState.hover * 0.10);

      coreShadowMesh.position.x = animState.posX + 0.08 - Math.sin(animState.rotY) * 0.36;
      coreShadowMesh.position.y = animState.posY - 0.15 - Math.sin(animState.rotX) * 0.20 - hoverLift * 0.45;
      coreShadowMesh.scale.set(
        THREE.MathUtils.lerp(1.02, 0.64, absY) * animState.scale,
        THREE.MathUtils.lerp(1.02, 0.70, absX) * animState.scale,
        1
      );
      coreShadowMesh.rotation.set(animState.rotX * 0.45, animState.rotY * 0.42, animState.rotZ * 0.85);
      coreShadowMaterial.uniforms.uOpacity.value =
        THREE.MathUtils.lerp(0.10, 0.22, intro) * (1.0 - tiltMag * 0.20 + animState.hover * 0.08);
      coreShadowMaterial.uniforms.uSoftness.value = THREE.MathUtils.lerp(0.36, 0.48, animState.hover);

      // Track closest face index for accessibility callback
      const closestFace = animState.mixPos < -0.45 ? 0 : animState.mixPos > 0.45 ? 2 : 1;
      if (closestFace !== animState.lastReportedFace) {
        animState.lastReportedFace = closestFace;
        onFaceChangeRef.current?.(closestFace);
      }

      // Push uniforms directly to GPU (zero React re-renders!)
      const u = cardMaterial.uniforms;
      u.uTime.value = t;
      u.uMixPos.value = animState.mixPos;
      u.uTiltY.value = THREE.MathUtils.clamp(animState.rotY / 0.96, -1, 1);
      u.uTiltX.value = THREE.MathUtils.clamp(animState.rotX / 0.72, -1, 1);
      u.uVelocity.value = animState.velocity;
      u.uHover.value = animState.hover;
      u.uGlitch.value = animState.glitch;
      u.uIntro.value = intro;
      u.uReducedMotion.value = reduced ? 1 : 0;

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      cardGeometry.dispose();
      cardMaterial.dispose();
      ambientShadowGeometry.dispose();
      ambientShadowMaterial.dispose();
      coreShadowGeometry.dispose();
      coreShadowMaterial.dispose();
      placeholderTex.dispose();
      loadedTextures.forEach((tex) => tex.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      triggerCycleRef.current = null;
    };
  }, [pointerRef]);

  return (
    <div
      ref={containerRef}
      className="card-canvas-host"
      role="button"
      tabIndex={0}
      aria-label="Interactive 3D lenticular portrait card with three distinct portraits. Move cursor to tilt or click to cycle."
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerCycleRef.current?.();
        }
      }}
    />
  );
}
