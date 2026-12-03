"use strict";async function onForeground(){S.itin.active&&await wakeLock(!0),await getFix(),render(),navigator.onLine&&sync("foreground")}
