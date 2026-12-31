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
export {CardList} from './features/previews/cards.tsx';

import type {FacetSelf,KindName} from '@earendil-works/pi-roam/v1';
import {registerCard} from './features/files/card.tsx'; // @feature files
export function installWebFeatures(self:FacetSelf,kind:KindName){
 registerCard(self,kind); // @feature files
}
