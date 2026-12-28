// Only fixed codes cross the helper boundary. Never relay CLI errors, URLs,
// tokens or the contents of stderr to the panel.
export const displayIssues:Record<string,string>={
 connect:'Could not start the Cua CLI desktop channel.',
 target:'Invalid local Space. Access blocked.',
 service:'The Cua CLI does not offer all required desktop tools.',
 capture:'The Cua CLI could not capture this Space’s desktop.',
 size:'The display exceeds the frame size limit.',
 format:'The desktop service did not return a PNG.',
 input:'The desktop service rejected input.',
 timeout:'Timed out waiting for the desktop.',
 helper:'The desktop helper did not start or stopped unexpectedly.',
 access:'Space access could not be verified.',
 transport:'The panel could not reach the desktop channel.'
};
