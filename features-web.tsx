// The only entry point for optional web contributions. Remove a registration
// and its import to build without that feature; core never imports it directly.
import type {ComponentType} from 'react';
import {Agents as AgentMenu} from './features/agents/web.tsx';
import {SpaceGuide as CreationGuide} from './features/space-guide/web.tsx';

type Slots={
 Agents?:ComponentType<{space?:string}>;
 SpaceGuide?:ComponentType<{state:string|undefined}>;
};
const slots:Slots={
 Agents:AgentMenu,
 SpaceGuide:CreationGuide,
};
const hidden=()=>null;
export const {Agents=hidden,SpaceGuide=hidden}=slots;

// Bound owner controls are not removable display slots. No RPC client enters the view.
export {LoginPanel} from './features/previews/login-panel.tsx';
export {ownerDestination} from './features/previews/destination.ts';
