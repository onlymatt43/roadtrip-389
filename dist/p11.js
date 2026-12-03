"use strict";function viewSettings(){const e=S.settings;return`<h2>\u2699\uFE0F R\xE9glages</h2>
    <label for="set-speed">Vitesse moyenne (km/h)</label><input id="set-speed" type="number" inputmode="numeric" value="${e.speed}" data-chg="set" data-k="speed">
    <label for="set-tank">R\xE9servoir plein = autonomie (km)</label><input id="set-tank" type="number" inputmode="numeric" value="${e.tank}" data-chg="set" data-k="tank">
    <label for="set-margin">Marge de s\xE9curit\xE9 carburant (%)</label><input id="set-margin" type="number" inputmode="numeric" value="${e.margin}" data-chg="set" data-k="margin">
    <label for="set-dir">Sens du trajet</label><select id="set-dir" data-chg="set" data-k="dir"><option value="N" ${e.dir==="N"?"selected":""}>Aller : Baie-Comeau \u2192 Goose Bay</option><option value="S" ${e.dir==="S"?"selected":""}>Retour : Goose Bay \u2192 Baie-Comeau</option></select>
    <label class="inline"><input type="checkbox" data-chg="night" ${e.night?"checked":""}> Mode nuit (rouge sombre)</label>
    <label class="inline"><input type="checkbox" data-chg="dim" ${e.dim?"checked":""}> Luminosit\xE9 minimale (fond tr\xE8s sombre, m\xE9nage la batterie)</label>
    <h2>\u{1F4BE} Donn\xE9es</h2>
    <div class="btns"><button data-act="exportfile" class="full pri">Exporter vers Fichiers (JSON)</button><button data-act="exportdl" class="full">T\xE9l\xE9charger le JSON</button></div>
    <label for="jsonfile">Importer un JSON</label><input id="jsonfile" type="file" accept=".json,application/json" data-chg="json">
    <h2>\u2139\uFE0F \xC9tat</h2>
    <div class="meta">Version ${VERSION} \xB7 stockage persistant : ${persisted==null?"?":persisted?"oui \u2705":"non (iOS peut le vider si tu n'ouvres pas l'app)"}</div>
    <div class="meta">Derni\xE8re synchro : ${META.lastSync?new Date(META.lastSync).toLocaleString("fr-CA"):"jamais"}${META.lastFailed?" \xB7 derni\xE8re tentative \xE9chou\xE9e ("+esc(META.lastError||"")+")":""}</div>
    <div class="meta">\xC9cran maintenu allum\xE9 : ${"wakeLock"in navigator?"disponible":"non disponible sur ce navigateur"}</div>
    <button class="big" data-act="sync">\u{1F504} Synchroniser maintenant</button>`}function render(){document.body.classList.toggle("night",!!S.settings.night),document.body.classList.toggle("dim",!!S.settings.dim),document.querySelectorAll("#tabs button").forEach(a=>a.classList.toggle("on",a.dataset.tab===tab));const e=document.activeElement;if(e&&/INPUT|TEXTAREA|SELECT/.test(e.tagName)&&$("#view").contains(e)){renderTop();return}const t=window.scrollY;$("#view").innerHTML={today:viewToday,route:viewRoute,trips:viewTrips,settings:viewSettings}[tab](),window.scrollTo(0,t),renderTop()}function openModal(e){const t=$("#modal");t.innerHTML=`<div class="sheet">${e}</div>`,t.hidden=!1}function closeModal(){$("#modal").hidden=!0,$("#modal").innerHTML=""}
