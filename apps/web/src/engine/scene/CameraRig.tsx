import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { OrbitControls as Orbit } from 'three-stdlib';
import type { LayoutNode } from '../../types/replay';
import { floorX, floorZ, faceSide, shelfBase, type View } from './facility';

interface Props {
  view: View;
  picker?: LayoutNode;
  selected: LayoutNode;
  expanded: boolean;
  preview?: boolean;
  station?:{x:number;z:number};
}

export function CameraRig({ view, picker, selected, expanded, preview, station }: Props) {
  const controls = useRef<Orbit>(null!);
  const camera = useThree(state => state.camera) as PerspectiveCamera;
  const { width, height } = useThree(state => state.size);
  const invalidate = useThree(state => state.invalidate);
  const first = useRef(true);
  const reduce = useRef(window.matchMedia('(prefers-reduced-motion: reduce)'));
  const moving = useRef(true);
  const following = useRef(false);
  const goal = useRef({ target: new Vector3(), position: new Vector3(), fov: 42 }).current;
  const mobile = width <= 820;
  const panelWidth = mobile || expanded || preview ? 0 : Math.min(350, Math.max(274, width * .222));

  useLayoutEffect(() => {

    // Keep the subject centered in the unobstructed section of the viewport.
    const dx = panelWidth ? (panelWidth - 54) * 0.5 : 0;
    const dy = preview ? -3 : expanded ? 28 : mobile ? height>640 ? -2 : -14 : -8;
    camera.setViewOffset(width, height, dx, dy, width, height);
    following.current = view.mode === 'follow';
    moving.current = true;
    invalidate();
  }, [camera, view, width, height, panelWidth, mobile, invalidate, expanded, preview]);

  useFrame((_, delta) => {
    const orbit = controls.current;
    if (!orbit || (!moving.current && !following.current)) return;
    const { position, target } = goal;
    goal.fov = 43;
    if (station&&view.mode==='follow') {
      target.set(station.x,1.05,station.z);
      position.copy(target).add(station.z<3?new Vector3(-5.4,3.28,1.85):station.z>22?new Vector3(-3.3,2.53,-5.18):new Vector3(3.2,2.68,4.59));
    } else if(view.mode==='overview') {
      const available=width-panelWidth-(preview?0:mobile?16:expanded?35:100);
      const high=height-(preview?0:expanded?90:mobile?Math.min(312,height*.48):182);
      const span=Math.max(149*width/Math.max(180,available),70*width/Math.max(120,high));
      goal.fov=12;
      const distance=span*height/width/(2*Math.tan(MathUtils.degToRad(goal.fov/2)));
      target.set(-2.7,2.45,4);
      position.set(.44,.55,.91).normalize().multiplyScalar(distance).add(target);
    } else if (view.mode === 'top') {
      const available = Math.max(210, width - panelWidth - (preview ? 20 :mobile ? 26 : expanded ? 66 : 132));
      const high = height - (preview?22:expanded ? 106 : mobile ? Math.min(height*.5,300) : 218);
      const scale = Math.max(133 * width / available, (preview?84:75) * width / Math.max(210, high));
      goal.fov = 10;
      const distance = scale * height / width / (2 * Math.tan(MathUtils.degToRad(goal.fov / 2)));
      target.set(-3,0,3);
      position.set(-3, distance * 0.982, distance * 0.19+3);
    } else if (view.mode === 'area' && view.area) {
      target.set(view.area.x, 1, view.area.z);
      position.copy(target).add(new Vector3(-8, 24, 19));
    } else if (view.mode === 'orbit') {
      target.set(8, 0, 1);
      position.set(-30, 39, 38);
    } else if (view.mode === 'rack') {
      const side = faceSide(selected.y);
      target.set(floorX(selected.y) + side * 0.88, shelfBase[selected.level] + 0.84, floorZ(selected.x));
      position.copy(target).add(new Vector3(side * 3.94, 1.68, selected.x < 403 ? 2.8 : -2.8));
      position.x = MathUtils.clamp(position.x,-49.55,49.55);
    } else if (picker) {
      const x = floorX(picker.y);
      const z = floorZ(picker.x);
      target.set(x, 1.06, z);
      // Face the central corridor first, then look diagonally through the cutaway.
      if (picker.x === 403) position.set(x + (x < -39 ? 8.5 : -8.5), 5.2, z + 1.08);
      else if (picker.x === 66 || picker.x === 686 || Math.abs(picker.y-selected.y)>=65)
        position.set(x, 12, z + (z<0?4:-4));
      else {
        const side=faceSide(selected.y);
        const height=shelfBase[selected.level];
        target.set(x-.45*side,Math.max(1.02,height*.62+.52),z);
        position.set(x+3.84*side,3.09+height*.55,picker.x<403?Math.min(1.9,z+4.86):Math.max(.85,z-4.86));
      }
    }

    const fraction = first.current || reduce.current.matches ? 1 : 1 - Math.exp(-Math.min(delta, 0.1) * 8);
    first.current = false;
    orbit.target.lerp(target, fraction);
    camera.position.lerp(position, fraction);
    camera.fov = MathUtils.lerp(camera.fov, goal.fov, fraction);
    const settled = camera.position.distanceToSquared(position) < 0.0001 &&
      orbit.target.distanceToSquared(target) < 0.0001 && Math.abs(goal.fov - camera.fov) < 0.01;
    if (settled) {
      orbit.target.copy(target);
      camera.position.copy(position);
      camera.fov = goal.fov;
      moving.current = false;
    } else invalidate();
    camera.near = Math.max(0.12, camera.position.distanceTo(orbit.target) * 0.036);
    camera.updateProjectionMatrix();
    orbit.update();
  });

  return <OrbitControls ref={controls} makeDefault enablePan={!preview} enableZoom={!preview} enableDamping dampingFactor={0.16}
    enableRotate={view.mode !== 'top'} minDistance={2.5} maxDistance={2400}
    maxPolarAngle={Math.PI * 0.486} onChange={() => {
      if (!controls.current || moving.current) return;
      const near = Math.max(0.12, camera.position.distanceTo(controls.current.target) * 0.036);
      if (Math.abs(camera.near - near) > 0.01) {
        camera.near = near;
        camera.updateProjectionMatrix();
      }
    }} onStart={() => {
      moving.current = false;
      following.current = false;
    }} />;
}
