// Only fixed codes cross the helper boundary. Never relay SDK errors, URLs,
// tokens or the contents of stderr to the panel.
export const displayIssues:Record<string,string>={
 sdk:'Could not load the native Cua SDK.',
 connect:'The Cua SDK could not attach to this Space.',
 target:'The SDK returned a different Space. Access blocked.',
 service:'The SDK could not reach the guest desktop service.',
 capture:'The Cua SDK could not capture the display.',
 size:'The display exceeds the frame size limit.',
 format:'The desktop service did not return a PNG.',
 input:'The desktop service rejected input.',
 timeout:'Timed out waiting for the desktop.',
 helper:'The desktop helper did not start or stopped unexpectedly.',
 access:'Space access could not be verified.',
 transport:'The panel could not reach the desktop channel.'
};
