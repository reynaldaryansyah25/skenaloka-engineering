import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { useTexture } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { Color, InstancedMesh, Object3D, RepeatWrapping } from 'three';
import concrete from './hangar_concrete_floor_diff_1k.jpg';
import { boxGeometry, building, cartonTexture, floorShading, type Part } from './building';

interface Props {
  parts: Part[];
  hidden: (x: number, z: number, overhead?: boolean) => boolean;
  onSelect?: (id: string) => void;
}

function Batch({ parts, hidden, onSelect }: Props) {
  const ref = useRef<InstancedMesh>(null!);
  const packaging = parts === building.cartons;
  const geometry = useMemo(() => boxGeometry(packaging), [packaging]);
  const texture = useMemo(() => packaging ? cartonTexture() : null, [packaging]);
  useLayoutEffect(() => {
    const matrix = new Object3D();
    const color = new Color();
    const mesh = ref.current;
    parts.forEach((part, i) => {
      const [x, y, z] = part.center;
      matrix.position.set(x, hidden(x, z, part.overhead) ? -20 : y, z);
      matrix.scale.set(...part.size);
      matrix.rotation.z = part.tilt || 0;
      matrix.updateMatrix();
      mesh.setMatrixAt(i, matrix.matrix);
      mesh.setColorAt(i, color.set(part.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [hidden, parts]);

  return <instancedMesh ref={ref} args={[geometry, undefined, parts.length]} castShadow receiveShadow
    onClick={onSelect ? event => {
      if (event.delta > 5 || event.instanceId === undefined) return;
      event.stopPropagation();
      const id = parts[event.instanceId].location;
      if (id) onSelect(id);
    } : undefined}>
    <meshStandardMaterial map={texture} vertexColors />
  </instancedMesh>;
}

interface FacilityProps {
  onSelect: (id: string) => void;
  showReserve: boolean;
  cutX?: number;
  upper?: boolean;
}

export const FacilityModel = memo(function FacilityModel({ onSelect, cutX, upper, showReserve }: FacilityProps) {
  const gl = useThree(state => state.gl);
  const floor = useTexture(concrete);
  const hidden = useMemo(() => (x: number, z: number, overhead = false) =>
    (overhead && !showReserve) || (cutX !== undefined && Math.abs(x - cutX) < 2.03 &&
      (overhead || (upper ? z < -0.4 : z > 3)) && Math.abs(z) < 24),
  [cutX, upper, showReserve]);
  const shading = useMemo(() => floorShading(hidden), [hidden]);
  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true;
    return () => shading.dispose();
  }, [gl, shading]);
  useLayoutEffect(() => {
    floor.wrapS = floor.wrapT = RepeatWrapping;
    floor.repeat.set(12, 7);
    floor.anisotropy = 8;
    floor.needsUpdate = true;
  }, [floor]);

  return <>
    <hemisphereLight args={['#edf4ff', '#efe0d0', 1.97]} />
    <directionalLight position={[-32, 55, -27]} intensity={1.8} color="#ffecd1" castShadow
      shadow-mapSize={[2048, 2048]} shadow-camera-left={-60} shadow-camera-right={60}
      shadow-camera-top={55} shadow-camera-bottom={-55} shadow-camera-far={155}
      shadow-normalBias={0.046} shadow-bias={-0.00025} shadow-radius={2.5} />
    <directionalLight position={[4, 5, 8]} intensity={0.56} color="#d7ecff" />
    <mesh rotation-x={-Math.PI / 2} position-y={-0.03} receiveShadow>
      <planeGeometry args={[540, 330]} />
      <meshStandardMaterial map={floor} color="#91acc6" emissive="#293a4b" roughness={0.97} />
    </mesh>
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[101, 55]} />
      <meshStandardMaterial map={floor} color={[2.75, 2.82, 3.2]} emissive="#646c76" roughness={0.48} />
    </mesh>
    <mesh rotation-x={-Math.PI / 2} position-y={0.004}>
      <planeGeometry args={[128, 64]} />
      <meshBasicMaterial map={shading} transparent depthWrite={false} />
    </mesh>
    <Batch parts={building.structure} hidden={hidden} />
    <Batch parts={building.cartons} hidden={hidden} onSelect={onSelect} />
  </>;
});
