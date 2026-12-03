/**
 * London street view — module entry point.
 *
 * Implements the contract's StreetViewRenderer: the host mounts it with a view-model, feeds
 * `update(props)` as the simulation advances, and translates keyboard/gamepad into StreetViewActions.
 */
import type {
  StreetViewCallbacks,
  StreetViewHandle,
  StreetViewProps,
  StreetViewRenderer,
} from '../../contracts/render';
import { STREET_VIEW_ID } from '../../contracts/render';
import { StreetView } from './renderer';

let active: StreetView | null = null;

const streetView: StreetViewRenderer<HTMLElement> = {
  id: STREET_VIEW_ID,
  mount(host: HTMLElement, props: StreetViewProps, callbacks: StreetViewCallbacks): StreetViewHandle {
    active?.destroy();
    const view = new StreetView(host, props, callbacks);
    active = view;
    void view.start();
    return view;
  },
};

export { StreetView };
export { DEFAULT_LOCATIONS } from './plan';
export { computeSceneLayout } from './layout';
export { resolvePalette } from './palette';
export { eraFromYear } from '../../contracts/render';
export type { StreetViewRenderer };

export default streetView;
