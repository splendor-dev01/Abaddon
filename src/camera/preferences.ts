// Presentation preferences are local to this device and never change shot accuracy or authority.
function stored(key: string) {
  try { return typeof localStorage !== 'undefined' && localStorage.getItem(key) === '1'; } catch { return false; }
}
export const CAMERA_PREF = { leftShoulder: stored('abaddon-camera-left'), reduceShake: stored('abaddon-camera-reduce-shake') };
export function saveCameraPreferences() {
  try {
    localStorage.setItem('abaddon-camera-left', CAMERA_PREF.leftShoulder ? '1' : '0');
    localStorage.setItem('abaddon-camera-reduce-shake', CAMERA_PREF.reduceShake ? '1' : '0');
  } catch { /* private browsing can deny storage */ }
}
