import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { useTexture } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import {type CanvasTexture, Color, CylinderGeometry, InstancedMesh, Object3D, RepeatWrapping } from 'three';
import {yardMap,floorShading} from './ground';
import {inspectionPanels,panelMap} from './surface';
import concrete from './hangar_concrete_floor_diff_1k.jpg';
import { boxGeometry, building, cartonTexture, type Part } from './building';

import type {Stock} from '../../types/replay';
import {shelfCases} from './inventory';

interface Props {
  parts: Part[];
  rounded?:boolean;
  packaging?:CanvasTexture;
  hidden: (x: number, z: number, overhead?: boolean) => boolean;
  onSelect?: (id: string) => void;
}

function Batch({ parts, hidden, onSelect, rounded, packaging }: Props) {
  const ref = useRef<InstancedMesh>(null!);
  const geometry=useMemo(()=>rounded?new CylinderGeometry(.5,.5,1,12):boxGeometry(!!packaging),[packaging,rounded]);
  const visible=useMemo(()=>parts.filter(({center:[x,,z],overhead})=>!hidden(x,z,overhead)),[parts,hidden]);
  useLayoutEffect(()=>()=>geometry.dispose(),[geometry]);
  useLayoutEffect(() => {
    const matrix = new Object3D();
    const color = new Color();
    const mesh = ref.current;
    mesh.count=visible.length;
    visible.forEach((part, i) => {
      const [x, y, z] = part.center;
      matrix.position.set(x,y,z);
      matrix.scale.set(...part.size);
      matrix.rotation.set(part.pitch??0,0,part.tilt??0);
      matrix.updateMatrix();
      mesh.setMatrixAt(i, matrix.matrix);
      mesh.setColorAt(i, color.set(part.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [visible]);

  return <instancedMesh ref={ref} args={[geometry, undefined, parts.length]} castShadow receiveShadow
    onClick={onSelect ? event => {
      if (event.delta > 5 || event.instanceId === undefined) return;
      event.stopPropagation();
      const id = visible[event.instanceId].location;
      if (id) onSelect(id);
    } : undefined}>
    <meshStandardMaterial metalness={packaging?0:.09} roughness={packaging?.88:.52} map={packaging??null} vertexColors={!rounded} />
  </instancedMesh>;
}

const InspectionLabels=memo(function InspectionLabels({row,upper}:{row:number;upper:boolean}){
  const panel=useMemo(()=>panelMap(inspectionPanels(row,upper),true),[row,upper]);
  useLayoutEffect(()=>()=>{panel.geometry.dispose();panel.texture.dispose()},[panel]);
  return <mesh geometry={panel.geometry}><meshBasicMaterial map={panel.texture}/></mesh>;
});

interface FacilityProps {
  inspectionRow?:number;
  nearSide?:boolean;
  initial:Stock[]; balances:Stock[];
  onSelect: (id: string) => void;
  showReserve: boolean;
  eco?:boolean;
  cutX?: number;
  upper?: boolean;
}

export const FacilityModel = memo(function FacilityModel({ initial, balances, onSelect, cutX, upper, showReserve, eco, inspectionRow,nearSide }: FacilityProps) {
  const backdrop=useMemo(()=>{
    const managed=new Set(initial.map(row=>row.location_id));
    return building.cartons.filter(part=>!part.location||!managed.has(part.location));
  },[initial]);
  const inventory=useMemo(()=>shelfCases(balances,initial),[balances,initial]);
  const gl = useThree(state => state.gl);
  const floor = useTexture(concrete);
  const paper=useMemo(cartonTexture,[]);
  useLayoutEffect(()=>()=>paper.dispose(),[paper]);
  const hidden = useMemo(() => (x: number, z: number, overhead = false) =>
    (overhead && !showReserve) || (cutX !== undefined && Math.abs(x - cutX) < 2.03 &&
      (overhead || (upper ? z < -0.4 : z > 3)) && Math.abs(z) < 24),
  [cutX, upper, showReserve]);
  const panels=useMemo(()=>panelMap([...building.panes,...building.rackSigns]),[]);
  useLayoutEffect(()=>()=>{panels.geometry.dispose();panels.texture.dispose()},[panels]);
  useLayoutEffect(()=>{
    // Keep fixed signs. A cut-away bank must not leave floating labels.
    panels.geometry.setDrawRange(0,6*(building.panes.length+(cutX===undefined?building.rackSigns.length:0)));
  },[panels,cutX]);
  const apron=useMemo(()=>yardMap(eco),[eco]);
  useLayoutEffect(()=>()=>apron.dispose(),[apron]);
  const shading = useMemo(() => floorShading(hidden,eco), [hidden,eco]);
  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true;
  }, [gl, shading, eco, initial]);
  useLayoutEffect(()=>()=>shading.dispose(),[shading]);
  useLayoutEffect(() => {
    floor.wrapS = floor.wrapT = RepeatWrapping;
    floor.repeat.set(12, 7);
    floor.anisotropy = 8;
    floor.needsUpdate = true;
  }, [floor]);

  return <>
    <hemisphereLight args={['#f2f6ff','#a3bcf1',1.47]} />
    <directionalLight key={String(eco)} position={[-32, 61, 25]} intensity={2.67} color="#fff3e3" castShadow
      shadow-mapSize={eco?[1024,1024]:[2048,2048]} shadow-camera-left={-67} shadow-camera-right={67}
      shadow-camera-top={65} shadow-camera-bottom={-65} shadow-camera-far={174}
      shadow-normalBias={0.046} shadow-bias={-0.00025} shadow-radius={2.5} />
    <directionalLight position={[21,19,-26]} intensity={1.13} color="#bcdfff" />
    <mesh rotation-x={-Math.PI / 2} position-y={-0.065}>
      <planeGeometry args={[540, 330]} />
      <meshBasicMaterial color="#161a26" />
    </mesh>
    <gridHelper args={[400,32,'#313c4b','#252e3e']} position-y={-.06}/>
    <mesh rotation-x={-Math.PI/2} position-y={-.035} receiveShadow>
      <planeGeometry args={[154,99]}/>
      <meshStandardMaterial map={floor} color="#596a83" emissive="#141c2b" roughness={.96}/>
    </mesh>
    <mesh rotation-x={-Math.PI/2} position-y={-.018}>
      <planeGeometry args={[154,99]}/>
      <meshBasicMaterial map={apron} transparent depthWrite={false}/>
    </mesh>
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[101, 55]} />
      <meshStandardMaterial map={floor} color={[3.65, 3.93, 4.45]} emissive="#63748d" roughness={.56} />
    </mesh>
    <mesh rotation-x={-Math.PI / 2} position-y={0.004}>
      <planeGeometry args={[101, 55]} />
      <meshBasicMaterial map={shading} transparent depthWrite={false} />
    </mesh>
    <mesh geometry={panels.geometry}>
      <meshBasicMaterial map={panels.texture}/>
    </mesh>
    {inspectionRow!==undefined&&<InspectionLabels row={inspectionRow} upper={!!nearSide}/>}
    <Batch parts={building.rounds} rounded hidden={hidden}/>
    <Batch parts={building.structure} hidden={hidden} />
    <Batch packaging={paper} parts={backdrop} hidden={hidden} onSelect={onSelect} />
    {inventory.length>0&&<Batch packaging={paper} parts={inventory} hidden={hidden} onSelect={onSelect}/>}
  </>;
});
