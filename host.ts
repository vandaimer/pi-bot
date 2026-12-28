// Virtualization support is Cua's decision. PiBot only needs to be able to
// enforce the private store's POSIX owner and mode checks.
export function hostIssue(hasOwner=typeof process.getuid==='function'){
 return hasOwner?'':'unsupportedHost';
}
