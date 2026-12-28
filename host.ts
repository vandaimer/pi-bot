// The Pi server owns the runtime. Never infer support from the browser OS
// or from a Linux guest running on a different host platform.
export function hostIssue(platform:string=process.platform){
 return platform==='linux'?'':platform==='darwin'?'macHost':'unsupportedHost';
}
