export const guidance={
 action:'attachment',
 description:'To use a file the person just sent, pass attachment as the exact prefixed basename (e.g. 3fa9c21b-image.png) from that message’s file mention, not a path. Use the returned guestPath as data, never shell code. No automatic retries.',
 direction:(namespace:string)=>`For explicitly requested guest screenshots or files use the direct ${namespace}__deliver tool instead of code mode.`,
 blocked:' and direct delivery',
};
