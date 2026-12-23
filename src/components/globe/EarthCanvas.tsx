"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { OrbitControls, Stars } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { GlobeArc, GlobeHub, IssTelemetry, NaturalEvent } from "@/types";

const EARTH_RADIUS = 2.05;

export function latLngToVector3(lat: number, lng: number, radius = EARTH_RADIUS): THREE.Vector3 {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lng + 180) * Math.PI) / 180;
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

const ATMOSPHERE_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vPositionNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vPositionNormal = normalize((modelViewMatrix * vec4(position, 1.0)).xyz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ATMOSPHERE_FRAGMENT = `
  uniform vec3 glowColor;
  uniform float intensity;
  uniform float power;
  varying vec3 vNormal;
  varying vec3 vPositionNormal;
  void main() {
    float viewDot = abs(dot(vNormal, vPositionNormal));
    float fresnel = pow(max(0.0, 1.0 - viewDot), power) * intensity;
    gl_FragColor = vec4(glowColor, clamp(fresnel, 0.0, 0.92));
  }
`;

const OUTER_HALO_FRAGMENT = `
  uniform vec3 glowColor;
  varying vec3 vNormal;
  varying vec3 vPositionNormal;
  void main() {
    float rim = max(0.0, dot(-vNormal, vPositionNormal));
    float glow = pow(rim, 3.2) * 0.85;
    gl_FragColor = vec4(glowColor, clamp(glow, 0.0, 0.85));
  }
`;

interface EarthMeshProps {
  hubs: GlobeHub[];
  arcs: GlobeArc[];
  events?: NaturalEvent[];
  iss?: IssTelemetry | null;
  selectedHub?: GlobeHub | null;
  onSelectHub?: (hub: GlobeHub) => void;
  onSelectEvent?: (event: NaturalEvent) => void;
  showClouds: boolean;
  showArcs: boolean;
  showNightLights: boolean;
  showEvents: boolean;
  autoRotate: boolean;
}

function ArcLine({
  from,
  to,
  color,
  phaseOffset,
}: {
  from: THREE.Vector3;
  to: THREE.Vector3;
  color: string;
  phaseOffset: number;
}) {
  const pulseRef = useRef<THREE.Mesh>(null);

  const { curve, lineObj } = useMemo(() => {
    const distance = from.distanceTo(to);
    const mid = from.clone().add(to).multiplyScalar(0.5);
    mid.normalize().multiplyScalar(EARTH_RADIUS + Math.min(0.95, Math.max(0.28, distance * 0.28)));
    const q = new THREE.QuadraticBezierCurve3(from, mid, to);
    const pts = q.getPoints(56);
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    return { curve: q, lineObj: new THREE.Line(geo, mat) };
  }, [from, to, color]);

  useEffect(() => {
    return () => {
      lineObj.geometry.dispose();
      (lineObj.material as THREE.Material).dispose();
    };
  }, [lineObj]);

  useFrame(({ clock }) => {
    if (!pulseRef.current) return;
    const t = (clock.getElapsedTime() * 0.16 + phaseOffset) % 1;
    const pos = curve.getPoint(t);
    pulseRef.current.position.copy(pos);
  });

  return (
    <group>
      <primitive object={lineObj} />
      <mesh ref={pulseRef}>
        <sphereGeometry args={[0.022, 10, 10]} />
        <meshBasicMaterial color={color} transparent opacity={0.95} />
      </mesh>
    </group>
  );
}

function HubMarker({
  hub,
  selected,
  onSelect,
}: {
  hub: GlobeHub;
  selected: boolean;
  onSelect?: (hub: GlobeHub) => void;
}) {
  const ringRef = useRef<THREE.Mesh>(null);
  const pos = useMemo(() => latLngToVector3(hub.lat, hub.lng, EARTH_RADIUS + 0.022), [hub.lat, hub.lng]);
  const quat = useMemo(() => {
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), pos.clone().normalize());
    return q;
  }, [pos]);

  const color =
    selected
      ? "#ffffff"
      : hub.type === "spaceport"
        ? "#38bdf8"
        : hub.type === "observatory"
          ? "#a5f3fc"
          : hub.type === "research"
            ? "#34d399"
            : "#22d3ee";

  useFrame(({ clock }) => {
    if (!ringRef.current) return;
    const s = 1 + 0.55 * ((clock.getElapsedTime() * 0.8 + hub.lat * 0.1) % 1);
    ringRef.current.scale.set(s, s, 1);
    const mat = ringRef.current.material as THREE.MeshBasicMaterial;
    mat.opacity = Math.max(0.08, 0.72 * (1 - (s - 1) / 0.55));
  });

  return (
    <group position={pos} quaternion={quat}>
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.(hub);
        }}
        onPointerOver={() => {
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          document.body.style.cursor = "auto";
        }}
      >
        <sphereGeometry args={[selected ? 0.048 : 0.032, 14, 14]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh ref={ringRef}>
        <ringGeometry args={[0.04, 0.056, 24]} />
        <meshBasicMaterial color={selected ? "#22d3ee" : color} side={THREE.DoubleSide} transparent opacity={0.6} depthWrite={false} />
      </mesh>
      {selected && (
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.14]}>
          <cylinderGeometry args={[0.005, 0.005, 0.28, 8]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.85} />
        </mesh>
      )}
    </group>
  );
}

function EventMarker({
  event,
  onSelect,
}: {
  event: NaturalEvent;
  onSelect?: (event: NaturalEvent) => void;
}) {
  const pos = useMemo(() => latLngToVector3(event.lat, event.lng, EARTH_RADIUS + 0.025), [event.lat, event.lng]);
  const color = event.category.toLowerCase().includes("wildfire")
    ? "#fb923c"
    : event.category.toLowerCase().includes("storm")
      ? "#facc15"
      : "#f43f5e";

  return (
    <mesh
      position={pos}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.(event);
      }}
      onPointerOver={() => {
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "auto";
      }}
    >
      <octahedronGeometry args={[0.032, 0]} />
      <meshBasicMaterial color={color} />
    </mesh>
  );
}

function IssMarker({ iss }: { iss: IssTelemetry }) {
  const meshRef = useRef<THREE.Group>(null);
  const pos = useMemo(
    () => latLngToVector3(iss.latitude, iss.longitude, EARTH_RADIUS + 0.24),
    [iss.latitude, iss.longitude]
  );

  useFrame(({ clock }) => {
    if (meshRef.current) {
      meshRef.current.rotation.y = clock.getElapsedTime() * 1.4;
    }
  });

  return (
    <group position={pos}>
      <group ref={meshRef}>
        <mesh>
          <boxGeometry args={[0.035, 0.035, 0.035]} />
          <meshBasicMaterial color="#e0f2fe" />
        </mesh>
        <mesh position={[0.055, 0, 0]}>
          <boxGeometry args={[0.06, 0.018, 0.004]} />
          <meshBasicMaterial color="#22d3ee" />
        </mesh>
        <mesh position={[-0.055, 0, 0]}>
          <boxGeometry args={[0.06, 0.018, 0.004]} />
          <meshBasicMaterial color="#22d3ee" />
        </mesh>
      </group>
    </group>
  );
}

function CameraController({
  targetHub,
  controlsRef,
  autoRotate,
}: {
  targetHub?: GlobeHub | null;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  autoRotate: boolean;
}) {
  const { camera } = useThree();
  const desiredPos = useRef<THREE.Vector3 | null>(null);

  useEffect(() => {
    if (!targetHub) {
      desiredPos.current = null;
      return;
    }
    const dir = latLngToVector3(targetHub.lat, targetHub.lng, 1).normalize();
    desiredPos.current = dir.multiplyScalar(4.8);
  }, [targetHub]);

  useFrame(() => {
    if (desiredPos.current) {
      camera.position.lerp(desiredPos.current, 0.065);
      if (camera.position.distanceTo(desiredPos.current) < 0.05) {
        desiredPos.current = null;
      }
      controlsRef.current?.update();
    } else if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  });

  return null;
}

function EarthScene(props: EarthMeshProps) {
  const groupRef = useRef<THREE.Group>(null);
  const cloudRef = useRef<THREE.Mesh>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  const [dayMap, nightMap, bumpMap, specMap, cloudsMap] = useLoader(
    THREE.TextureLoader,
    [
      "/textures/earth-day.png",
      "/textures/earth-night.png",
      "/textures/earth-bump.png",
      "/textures/earth-spec.png",
      "/textures/earth-clouds.png",
    ],
    (loader) => {
      loader.setCrossOrigin("anonymous");
    }
  );

  const innerAtmosUniforms = useMemo(
    () => ({
      glowColor: { value: new THREE.Color("#22d3ee") },
      intensity: { value: 0.92 },
      power: { value: 3.1 },
    }),
    []
  );

  const outerAtmosUniforms = useMemo(
    () => ({
      glowColor: { value: new THREE.Color("#2d7eff") },
    }),
    []
  );

  const hubMap = useMemo(() => {
    const m = new Map<string, GlobeHub>();
    for (const h of props.hubs) m.set(h.id, h);
    return m;
  }, [props.hubs]);

  useFrame((_, delta) => {
    if (cloudRef.current) {
      cloudRef.current.rotation.y += delta * 0.018;
    }
  });

  return (
    <>
      <color attach="background" args={["#03060d"]} />
      <ambientLight intensity={0.42} color="#b7d4ff" />
      <directionalLight position={[6, 2.5, 5]} intensity={2.2} color="#e8f3ff" />
      <directionalLight position={[-6, -2, -4]} intensity={0.55} color="#1e40af" />
      <pointLight position={[0, 5, -5]} intensity={0.9} color="#22d3ee" />

      <Stars radius={85} depth={50} count={3600} factor={3.2} saturation={0.2} fade speed={0.4} />

      <group ref={groupRef}>
        {/* Primary Earth surface */}
        <mesh>
          <sphereGeometry args={[EARTH_RADIUS, 72, 72]} />
          <meshPhongMaterial
            map={dayMap}
            bumpMap={bumpMap}
            bumpScale={0.045}
            specularMap={specMap}
            specular={new THREE.Color("#3b82f6")}
            shininess={22}
            emissiveMap={props.showNightLights ? nightMap : undefined}
            emissive={props.showNightLights ? new THREE.Color("#ffe7b0") : new THREE.Color("#000000")}
            emissiveIntensity={props.showNightLights ? 0.72 : 0}
          />
        </mesh>

        {/* Cloud layer */}
        {props.showClouds && (
          <mesh ref={cloudRef}>
            <sphereGeometry args={[EARTH_RADIUS * 1.014, 64, 64]} />
            <meshStandardMaterial
              map={cloudsMap}
              transparent
              opacity={0.55}
              depthWrite={false}
              roughness={1}
              metalness={0}
            />
          </mesh>
        )}

        {/* Inner Fresnel atmospheric rim */}
        <mesh>
          <sphereGeometry args={[EARTH_RADIUS * 1.022, 64, 64]} />
          <shaderMaterial
            vertexShader={ATMOSPHERE_VERTEX}
            fragmentShader={ATMOSPHERE_FRAGMENT}
            uniforms={innerAtmosUniforms}
            blending={THREE.AdditiveBlending}
            transparent
            depthWrite={false}
          />
        </mesh>

        {/* Outer atmospheric scattering halo */}
        <mesh>
          <sphereGeometry args={[EARTH_RADIUS * 1.16, 64, 64]} />
          <shaderMaterial
            vertexShader={ATMOSPHERE_VERTEX}
            fragmentShader={OUTER_HALO_FRAGMENT}
            uniforms={outerAtmosUniforms}
            blending={THREE.AdditiveBlending}
            side={THREE.BackSide}
            transparent
            depthWrite={false}
          />
        </mesh>

        {/* Connection arcs */}
        {props.showArcs &&
          props.arcs.map((arc, idx) => {
            const a = hubMap.get(arc.from);
            const b = hubMap.get(arc.to);
            if (!a || !b) return null;
            const color =
              arc.category === "orbital"
                ? "#38bdf8"
                : arc.category === "research"
                  ? "#34d399"
                  : arc.category === "climate"
                    ? "#67e8f9"
                    : "#2d7eff";
            return (
              <ArcLine
                key={arc.id}
                from={latLngToVector3(a.lat, a.lng, EARTH_RADIUS + 0.015)}
                to={latLngToVector3(b.lat, b.lng, EARTH_RADIUS + 0.015)}
                color={color}
                phaseOffset={idx * 0.13}
              />
            );
          })}

        {/* Interactive hubs */}
        {props.hubs.map((hub) => (
          <HubMarker
            key={hub.id}
            hub={hub}
            selected={props.selectedHub?.id === hub.id}
            onSelect={props.onSelectHub}
          />
        ))}

        {/* Live NASA EONET natural events */}
        {props.showEvents &&
          props.events?.slice(0, 35).map((ev) => (
            <EventMarker key={ev.id} event={ev} onSelect={props.onSelectEvent} />
          ))}

        {/* Live ISS marker */}
        {props.iss && <IssMarker iss={props.iss} />}

        {/* Faint orbital ring */}
        <mesh rotation={[Math.PI * 0.42, 0.25, 0]}>
          <ringGeometry args={[EARTH_RADIUS + 0.24, EARTH_RADIUS + 0.246, 128]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.14} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      </group>

      <OrbitControls
        ref={controlsRef}
        enablePan={false}
        enableDamping
        dampingFactor={0.055}
        minDistance={3.0}
        maxDistance={9.0}
        autoRotate={props.autoRotate && !props.selectedHub}
        autoRotateSpeed={0.38}
      />
      <CameraController
        targetHub={props.selectedHub}
        controlsRef={controlsRef}
        autoRotate={props.autoRotate}
      />
    </>
  );
}

export interface EarthCanvasProps extends Partial<EarthMeshProps> {
  hubs: GlobeHub[];
  arcs: GlobeArc[];
  className?: string;
}

export function EarthCanvas({
  hubs,
  arcs,
  events = [],
  iss = null,
  selectedHub = null,
  onSelectHub,
  onSelectEvent,
  showClouds = true,
  showArcs = true,
  showNightLights = true,
  showEvents = true,
  autoRotate = true,
  className,
}: EarthCanvasProps) {
  return (
    <div className={className ?? "h-full w-full"}>
      <Canvas
        camera={{ position: [0.6, 1.4, 5.45], fov: 42, near: 0.1, far: 200 }}
        dpr={[1, 2]}
        gl={{ antialias: true, powerPreference: "high-performance", alpha: true }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", (e) => {
            e.preventDefault();
          });
        }}
      >
        <EarthScene
          hubs={hubs}
          arcs={arcs}
          events={events}
          iss={iss}
          selectedHub={selectedHub}
          onSelectHub={onSelectHub}
          onSelectEvent={onSelectEvent}
          showClouds={showClouds}
          showArcs={showArcs}
          showNightLights={showNightLights}
          showEvents={showEvents}
          autoRotate={autoRotate}
        />
      </Canvas>
    </div>
  );
}
