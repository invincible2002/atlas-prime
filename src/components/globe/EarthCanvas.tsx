"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { OrbitControls, Stars } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { getSubsolarPoint } from "@/lib/utilities/solar";
import type { EarthquakeEvent, GlobeArc, GlobeHub, IssTelemetry, LocationResult, NaturalEvent } from "@/types";

export type GlobeSurfaceMode = "atlas" | "satellite";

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
  quakes?: EarthquakeEvent[];
  iss?: IssTelemetry | null;
  selectedHub?: GlobeHub | null;
  focusLocation?: LocationResult | null;
  onFocusArrived?: (location: LocationResult) => void;
  onSelectHub?: (hub: GlobeHub) => void;
  onSelectEvent?: (event: NaturalEvent) => void;
  onSelectQuake?: (quake: EarthquakeEvent) => void;
  showClouds: boolean;
  showArcs: boolean;
  showNightLights: boolean;
  showEvents: boolean;
  showQuakes?: boolean;
  showPlates?: boolean;
  showIssFootprint?: boolean;
  autoRotate: boolean;
  surfaceMode?: GlobeSurfaceMode;
  onSatelliteLoadState?: (loading: boolean) => void;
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

function FocusLocationBeacon({ location }: { location: LocationResult }) {
  const ringARef = useRef<THREE.Mesh>(null);
  const ringBRef = useRef<THREE.Mesh>(null);

  const pos = useMemo(
    () => latLngToVector3(location.lat, location.lng, EARTH_RADIUS + 0.025),
    [location.lat, location.lng]
  );
  const quat = useMemo(() => {
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), pos.clone().normalize());
    return q;
  }, [pos]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (ringARef.current) {
      const s = 1 + 1.15 * ((t * 0.95) % 1);
      ringARef.current.scale.set(s, s, 1);
      (ringARef.current.material as THREE.MeshBasicMaterial).opacity = Math.max(
        0.04,
        0.92 * (1 - (s - 1) / 1.15)
      );
    }
    if (ringBRef.current) {
      const s = 1 + 1.15 * (((t * 0.95) + 0.5) % 1);
      ringBRef.current.scale.set(s, s, 1);
      (ringBRef.current.material as THREE.MeshBasicMaterial).opacity = Math.max(
        0.04,
        0.78 * (1 - (s - 1) / 1.15)
      );
    }
  });

  return (
    <group position={pos} quaternion={quat}>
      <mesh>
        <sphereGeometry args={[0.042, 16, 16]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.068, 16, 16]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.35} depthWrite={false} />
      </mesh>
      <mesh ref={ringARef}>
        <ringGeometry args={[0.052, 0.072, 32]} />
        <meshBasicMaterial color="#22d3ee" side={THREE.DoubleSide} transparent opacity={0.85} depthWrite={false} />
      </mesh>
      <mesh ref={ringBRef}>
        <ringGeometry args={[0.052, 0.068, 32]} />
        <meshBasicMaterial color="#38bdf8" side={THREE.DoubleSide} transparent opacity={0.7} depthWrite={false} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.22]}>
        <cylinderGeometry args={[0.006, 0.002, 0.44, 10]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.9} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0, 0.44]}>
        <sphereGeometry args={[0.02, 12, 12]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
    </group>
  );
}

function getTargetOrbitDistance(loc: LocationResult): number {
  switch (loc.precision) {
    case "COORDINATES":
    case "EXACT_ADDRESS":
    case "LANDMARK_BUILDING":
    case "STREET_ROAD":
      return 2.85;
    case "VILLAGE_CENTROID":
    case "LOCALITY_NEIGHBOURHOOD":
      return 3.05;
    case "POSTAL_CODE":
      return 3.25;
    case "ADMINISTRATIVE":
      return loc.type === "country" ? 4.6 : 3.55;
    default:
      return 3.4;
  }
}

function CameraController({
  targetHub,
  focusLocation,
  onFocusArrived,
  controlsRef,
  autoRotate,
}: {
  targetHub?: GlobeHub | null;
  focusLocation?: LocationResult | null;
  onFocusArrived?: (location: LocationResult) => void;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  autoRotate: boolean;
}) {
  const { camera } = useThree();
  const targetDir = useRef<THREE.Vector3 | null>(null);
  const targetDist = useRef<number>(4.8);
  const pendingFocus = useRef<LocationResult | null>(null);

  useEffect(() => {
    if (focusLocation) {
      targetDir.current = latLngToVector3(focusLocation.lat, focusLocation.lng, 1).normalize();
      targetDist.current = getTargetOrbitDistance(focusLocation);
      pendingFocus.current = focusLocation;
      return;
    }
    pendingFocus.current = null;
    if (targetHub) {
      targetDir.current = latLngToVector3(targetHub.lat, targetHub.lng, 1).normalize();
      targetDist.current = 4.65;
    } else {
      targetDir.current = null;
    }
  }, [targetHub, focusLocation]);

  useFrame((_, delta) => {
    if (targetDir.current) {
      const currentDist = camera.position.length();
      const currentDir = camera.position.clone().normalize();
      const step = Math.min(1, delta * 3.2);

      // Rotate smoothly along the sphere surface so camera never clips inside Earth
      const qCurrent = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), currentDir);
      const qTarget = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), targetDir.current);
      qCurrent.slerp(qTarget, step);

      const newDir = new THREE.Vector3(0, 0, 1).applyQuaternion(qCurrent).normalize();
      const angularGap = currentDir.angleTo(targetDir.current);

      // Keep camera slightly higher mid-flight, then zoom in smoothly once aligned
      const desiredRadius =
        angularGap > 0.35 ? Math.max(currentDist, 4.9) : targetDist.current;
      const newDist = THREE.MathUtils.lerp(currentDist, desiredRadius, Math.min(1, delta * 2.8));

      camera.position.copy(newDir.multiplyScalar(newDist));
      controlsRef.current?.update();

      if (angularGap < 0.015 && Math.abs(newDist - targetDist.current) < 0.04) {
        const arrived = pendingFocus.current;
        targetDir.current = null;
        pendingFocus.current = null;
        if (arrived) onFocusArrived?.(arrived);
      }
    } else if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate && !focusLocation && !targetHub;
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

  const [satelliteMap, setSatelliteMap] = useState<THREE.Texture | null>(null);
  const satTextureRef = useRef<THREE.Texture | null>(null);
  const wantSatellite = props.surfaceMode === "satellite";
  const isSatellite = wantSatellite && satelliteMap !== null;
  const onSatLoadRef = useRef(props.onSatelliteLoadState);

  useEffect(() => {
    onSatLoadRef.current = props.onSatelliteLoadState;
  }, [props.onSatelliteLoadState]);

  useEffect(() => {
    if (!wantSatellite || satTextureRef.current) return;
    let cancelled = false;
    onSatLoadRef.current?.(true);
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(
      "/textures/earth-satellite.jpg",
      (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        satTextureRef.current = tex;
        setSatelliteMap(tex);
        onSatLoadRef.current?.(false);
      },
      undefined,
      () => {
        if (!cancelled) onSatLoadRef.current?.(false);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [wantSatellite]);

  useEffect(() => {
    return () => {
      if (satTextureRef.current) {
        satTextureRef.current.dispose();
        satTextureRef.current = null;
      }
    };
  }, []);

  const innerMatRef = useRef<THREE.ShaderMaterial>(null);
  const outerMatRef = useRef<THREE.ShaderMaterial>(null);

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

  useEffect(() => {
    if (innerMatRef.current) {
      innerMatRef.current.uniforms.glowColor.value.set(isSatellite ? "#60a5fa" : "#22d3ee");
      innerMatRef.current.uniforms.intensity.value = isSatellite ? 0.65 : 0.92;
    }
    if (outerMatRef.current) {
      outerMatRef.current.uniforms.glowColor.value.set(isSatellite ? "#3b82f6" : "#2d7eff");
    }
  }, [isSatellite]);

  const hubMap = useMemo(() => {
    const m = new Map<string, GlobeHub>();
    for (const h of props.hubs) m.set(h.id, h);
    return m;
  }, [props.hubs]);

  // Real-time solar terminator vector synced to live UTC / WhereTheISS ephemeris
  const sunPosition = useMemo<[number, number, number]>(() => {
    const sub =
      props.iss && Number.isFinite(props.iss.solarLat) && Number.isFinite(props.iss.solarLon)
        ? { lat: props.iss.solarLat, lng: props.iss.solarLon }
        : getSubsolarPoint();
    const v = latLngToVector3(sub.lat, sub.lng, 12);
    return [v.x, v.y, v.z];
  }, [props.iss]);

  // 3D ISS inclined orbital ground-track ring passing near current ISS position
  const issOrbitLine = useMemo(() => {
    const r = EARTH_RADIUS + 0.24;
    const inc = (51.64 * Math.PI) / 180;
    const refLng = props.iss?.longitude ?? 80;
    const refLat = props.iss?.latitude ?? 16;
    // Approximate ascending node longitude from current point along 51.64° inclined orbit
    const sinArg = Math.max(-0.999, Math.min(0.999, Math.sin((refLat * Math.PI) / 180) / Math.sin(inc)));
    const arg = Math.asin(sinArg);
    const nodeLngRad = (refLng * Math.PI) / 180 - Math.atan2(Math.sin(arg) * Math.cos(inc), Math.cos(arg));

    const pts: THREE.Vector3[] = [];
    const segments = 128;
    for (let i = 0; i <= segments; i++) {
      const u = (i / segments) * Math.PI * 2;
      const latRad = Math.asin(Math.sin(inc) * Math.sin(u));
      const lonRad = nodeLngRad + Math.atan2(Math.cos(inc) * Math.sin(u), Math.cos(u));
      pts.push(latLngToVector3((latRad * 180) / Math.PI, (lonRad * 180) / Math.PI, r));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: "#38bdf8",
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    return new THREE.Line(geo, mat);
  }, [props.iss]);

  useEffect(() => {
    return () => {
      issOrbitLine.geometry.dispose();
      (issOrbitLine.material as THREE.Material).dispose();
    };
  }, [issOrbitLine]);

  useFrame((_, delta) => {
    if (cloudRef.current) {
      cloudRef.current.rotation.y += delta * 0.018;
    }
  });

  return (
    <>
      <color attach="background" args={["#03060d"]} />
      <ambientLight
        intensity={isSatellite ? 0.78 : 0.28}
        color={isSatellite ? "#ffffff" : "#9fc2f8"}
      />
      <directionalLight
        position={sunPosition}
        intensity={isSatellite ? 2.2 : 2.45}
        color={isSatellite ? "#fffdf8" : "#fff7e8"}
      />
      <directionalLight
        position={[-sunPosition[0], -sunPosition[1], -sunPosition[2]]}
        intensity={isSatellite ? 0.38 : 0.26}
        color={isSatellite ? "#1e3a8a" : "#172554"}
      />
      <pointLight
        position={[0, 5, -5]}
        intensity={isSatellite ? 0.25 : 0.55}
        color={isSatellite ? "#93c5fd" : "#22d3ee"}
      />

      <Stars radius={85} depth={50} count={3600} factor={3.2} saturation={0.2} fade speed={0.4} />

      <group ref={groupRef}>
        {/* Primary Earth surface */}
        <mesh>
          <sphereGeometry args={[EARTH_RADIUS, 72, 72]} />
          <meshPhongMaterial
            map={isSatellite ? satelliteMap : dayMap}
            bumpMap={bumpMap}
            bumpScale={isSatellite ? 0.055 : 0.045}
            specularMap={specMap}
            specular={new THREE.Color(isSatellite ? "#60a5fa" : "#3b82f6")}
            shininess={isSatellite ? 14 : 22}
            emissiveMap={props.showNightLights ? nightMap : undefined}
            emissive={props.showNightLights ? new THREE.Color("#ffe7b0") : new THREE.Color("#000000")}
            emissiveIntensity={props.showNightLights ? (isSatellite ? 0.52 : 0.72) : 0}
          />
        </mesh>

        {/* Cloud layer */}
        {props.showClouds && (
          <mesh ref={cloudRef}>
            <sphereGeometry args={[EARTH_RADIUS * 1.014, 64, 64]} />
            <meshStandardMaterial
              map={cloudsMap}
              transparent
              opacity={isSatellite ? 0.42 : 0.55}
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
            ref={innerMatRef}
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
            ref={outerMatRef}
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

        {/* Live USGS Earthquakes */}
        {props.showQuakes &&
          props.quakes?.slice(0, 50).map((q) => (
            <QuakeMarker key={q.id} quake={q} onSelect={props.onSelectQuake} />
          ))}

        {/* Live ISS marker */}
        {props.iss && <IssMarker iss={props.iss} />}

        {/* Live ISS Radio Visibility Footprint Ring on globe surface */}
        {props.iss && (props.showIssFootprint ?? true) && <IssFootprintRing3D iss={props.iss} />}

        {/* PB2002 Tectonic Plate Boundaries */}
        {props.showPlates && <TectonicPlates3D />}

        {/* Precision Searched Location Beacon */}
        {props.focusLocation && <FocusLocationBeacon location={props.focusLocation} />}

        {/* Live 51.64° inclined ISS orbital track */}
        <primitive object={issOrbitLine} />
      </group>

      <OrbitControls
        ref={controlsRef}
        enablePan={false}
        enableDamping
        dampingFactor={0.055}
        minDistance={2.55}
        maxDistance={9.0}
        autoRotate={props.autoRotate && !props.selectedHub && !props.focusLocation}
        autoRotateSpeed={0.38}
      />
      <CameraController
        targetHub={props.selectedHub}
        focusLocation={props.focusLocation}
        onFocusArrived={props.onFocusArrived}
        controlsRef={controlsRef}
        autoRotate={props.autoRotate}
      />
    </>
  );
}

function QuakeMarker({
  quake,
  onSelect,
}: {
  quake: EarthquakeEvent;
  onSelect?: (quake: EarthquakeEvent) => void;
}) {
  const ringRef = useRef<THREE.Mesh>(null);
  const pos = useMemo(
    () => latLngToVector3(quake.lat, quake.lng, EARTH_RADIUS + 0.024),
    [quake.lat, quake.lng]
  );
  const quat = useMemo(() => {
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), pos.clone().normalize());
    return q;
  }, [pos]);

  const magNorm = Math.max(0.25, Math.min(1.5, (quake.magnitude - 1.5) / 4));
  const color = quake.magnitude >= 5.5 ? "#ef4444" : quake.magnitude >= 4.0 ? "#f97316" : "#facc15";

  useFrame(({ clock }) => {
    if (!ringRef.current) return;
    const cycle = (clock.getElapsedTime() * (0.65 + magNorm * 0.4) + Math.abs(quake.lng) * 0.05) % 1;
    const scale = 0.8 + cycle * (1.2 + magNorm * 0.8);
    ringRef.current.scale.set(scale, scale, 1);
    (ringRef.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0.05, 0.78 * (1 - cycle));
  });

  return (
    <group position={pos} quaternion={quat}>
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.(quake);
        }}
        onPointerOver={() => {
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          document.body.style.cursor = "auto";
        }}
      >
        <circleGeometry args={[0.018 + magNorm * 0.022, 16]} />
        <meshBasicMaterial color={color} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={ringRef}>
        <ringGeometry args={[0.026 + magNorm * 0.018, 0.036 + magNorm * 0.022, 24]} />
        <meshBasicMaterial color={color} side={THREE.DoubleSide} transparent opacity={0.75} depthWrite={false} />
      </mesh>
    </group>
  );
}

function TectonicPlates3D() {
  const [lineObj, setLineObj] = useState<THREE.LineSegments | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/data/tectonic-plates.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((fc: GeoJSON.FeatureCollection | null) => {
        if (cancelled || !fc?.features) return;
        const positions: number[] = [];
        const r = EARTH_RADIUS + 0.009;
        const pushLine = (coords: number[][]) => {
          for (let i = 0; i < coords.length - 1; i++) {
            const a = coords[i];
            const b = coords[i + 1];
            if (!Array.isArray(a) || !Array.isArray(b) || Math.abs(a[0] - b[0]) > 180) continue;
            const va = latLngToVector3(a[1], a[0], r);
            const vb = latLngToVector3(b[1], b[0], r);
            positions.push(va.x, va.y, va.z, vb.x, vb.y, vb.z);
          }
        };
        for (const ft of fc.features) {
          const g = ft.geometry;
          if (!g) continue;
          if (g.type === "LineString") pushLine(g.coordinates);
          else if (g.type === "MultiLineString") g.coordinates.forEach(pushLine);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        const mat = new THREE.LineBasicMaterial({
          color: "#fb923c",
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        });
        setLineObj(new THREE.LineSegments(geo, mat));
      })
      .catch(() => {
        // leave empty on failure
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (lineObj) {
        lineObj.geometry.dispose();
        (lineObj.material as THREE.Material).dispose();
      }
    };
  }, [lineObj]);

  return lineObj ? <primitive object={lineObj} /> : null;
}

function IssFootprintRing3D({ iss }: { iss: IssTelemetry }) {
  const lineObj = useMemo(() => {
    const earthR = 6371;
    const alt = Math.max(150, Math.min(2000, iss.altitudeKm));
    const halfAngle = Math.acos(earthR / (earthR + alt));
    const lat1 = (iss.latitude * Math.PI) / 180;
    const lng1 = (iss.longitude * Math.PI) / 180;
    const r = EARTH_RADIUS + 0.013;
    const pts: THREE.Vector3[] = [];
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const brng = (i / steps) * Math.PI * 2;
      const sinLat2 =
        Math.sin(lat1) * Math.cos(halfAngle) +
        Math.cos(lat1) * Math.sin(halfAngle) * Math.cos(brng);
      const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat2)));
      const lng2 =
        lng1 +
        Math.atan2(
          Math.sin(brng) * Math.sin(halfAngle) * Math.cos(lat1),
          Math.cos(halfAngle) - Math.sin(lat1) * Math.sin(lat2)
        );
      pts.push(latLngToVector3((lat2 * 180) / Math.PI, (lng2 * 180) / Math.PI, r));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: "#34d399",
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    return new THREE.Line(geo, mat);
  }, [iss.latitude, iss.longitude, iss.altitudeKm]);

  useEffect(() => {
    return () => {
      lineObj.geometry.dispose();
      (lineObj.material as THREE.Material).dispose();
    };
  }, [lineObj]);

  return <primitive object={lineObj} />;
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
  quakes = [],
  iss = null,
  selectedHub = null,
  focusLocation = null,
  onFocusArrived,
  onSelectHub,
  onSelectEvent,
  onSelectQuake,
  showClouds = true,
  showArcs = true,
  showNightLights = true,
  showEvents = true,
  showQuakes = false,
  showPlates = false,
  showIssFootprint = true,
  autoRotate = true,
  surfaceMode = "atlas",
  onSatelliteLoadState,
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
          quakes={quakes}
          iss={iss}
          selectedHub={selectedHub}
          focusLocation={focusLocation}
          onFocusArrived={onFocusArrived}
          onSelectHub={onSelectHub}
          onSelectEvent={onSelectEvent}
          onSelectQuake={onSelectQuake}
          showClouds={showClouds}
          showArcs={showArcs}
          showNightLights={showNightLights}
          showEvents={showEvents}
          showQuakes={showQuakes}
          showPlates={showPlates}
          showIssFootprint={showIssFootprint}
          autoRotate={autoRotate}
          surfaceMode={surfaceMode}
          onSatelliteLoadState={onSatelliteLoadState}
        />
      </Canvas>
    </div>
  );
}
