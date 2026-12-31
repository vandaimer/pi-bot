import * as adapter from './adapter.ts';
import {previewServer} from './features-adapter.ts';

// Bind here so the server composition module never imports its consumer (adapter).
export const {forwardPlan,confirmed,launch,previews}=previewServer(adapter);
export {allowed,checkHttp,ttl,type Entry,type Operation,type ForwardResult,type Handle} from './features-adapter.ts';
