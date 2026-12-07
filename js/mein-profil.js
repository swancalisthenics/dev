// "Mein Profil": Formular laden/speichern, Profilbild hochladen/entfernen,
// Passwort aendern. Bewusst nicht in main.js, damit Besucher der
// oeffentlichen Seiten diesen Code nicht mitladen - nur pages/mein-profil.html
// bindet diese Datei ein, nach main.js (braucht initAuthGate(), showToast(),
// setAvatarDisplay() und wireDraftInputs() von dort bzw. aus site-chrome.js).

// Fuellt das "Mein Profil"-Formular beim Laden mit den echten, eigenen
// Daten statt der frueheren "Max Mustermann"-Platzhalterwerte. Fehlt die
// profiles-Zeile noch (z.B. direkt nach der Einladung, vor dem ersten
// Speichern), bleiben Name/Social-Links leer und die E-Mail faellt auf die
// Auth-Konto-Adresse zurueck - kein Fehlerfall, einfach ein neues Profil.
async function loadOwnProfileIntoForm(session) {
    const { data: profile } = await supabaseClient
        .from('profiles')
        .select('name, email, email_oeffentlich, instagram, tiktok, profilbild_url')
        .eq('id', session.user.id)
        .single();
    document.getElementById('profileName').value = profile?.name || '';
    document.getElementById('profileEmail').value = profile?.email || session.user.email;
    document.getElementById('profileEmailShare').checked = !!profile?.email_oeffentlich;
    document.getElementById('profileInstagram').value = profile?.instagram || '';
    document.getElementById('profileTiktok').value = profile?.tiktok || '';
    const avatarPlaceholder = document.getElementById('profileAvatarPlaceholder');
    if (avatarPlaceholder) {
        setAvatarDisplay(avatarPlaceholder, profile?.profilbild_url, (profile?.name || session.user.email).charAt(0).toUpperCase());
    }
    document.getElementById('profileAvatarRemove').hidden = !profile?.profilbild_url;
    // Ueberschreibt die gerade geladenen Server-Werte mit einem lokalen
    // Entwurf, falls vorhanden - ein Entwurf existiert nur, wenn zuvor etwas
    // eingetippt, aber nie gespeichert wurde (z.B. Tab auf dem Handy
    // geschlossen), ist also immer neuer als der Serverstand.
    currentProfileDraftKey = `profil-entwurf:${session.user.id}`;
    wireDraftInputs(currentProfileDraftKey, ['profileName', 'profileInstagram', 'profileTiktok', 'profileEmailShare']);
    if (avatarPlaceholder && !profile?.profilbild_url) {
        const name = document.getElementById('profileName').value;
        avatarPlaceholder.textContent = (name || session.user.email).charAt(0).toUpperCase();
    }
}

let currentProfileDraftKey = null;

// Leert das Formular beim Abmelden wirklich (nicht nur ausblenden) - sonst
// stuenden die Daten der vorherigen Person weiterhin im DOM, nur optisch
// versteckt (z. B. ueber die Entwicklertools trotzdem einsehbar). Betrifft
// auch die (nie serverseitig gespeicherten) Passwort-Felder, falls beim
// Abmelden gerade etwas eingetippt, aber nicht abgeschickt war.
function clearProfileForm() {
    if (currentProfileDraftKey) clearDraft(currentProfileDraftKey);
    currentProfileDraftKey = null;
    document.getElementById('profileName').value = '';
    document.getElementById('profileEmail').value = '';
    document.getElementById('profileEmailShare').checked = false;
    document.getElementById('profileInstagram').value = '';
    document.getElementById('profileTiktok').value = '';
    document.getElementById('oldPassword').value = '';
    document.getElementById('newPassword').value = '';
    document.getElementById('newPasswordConfirm').value = '';
    document.getElementById('instagramInfo').classList.remove('is-visible');
    document.getElementById('tiktokInfo').classList.remove('is-visible');
    document.getElementById('instagramError').hidden = true;
    document.getElementById('tiktokError').hidden = true;
    const avatarPlaceholder = document.getElementById('profileAvatarPlaceholder');
    if (avatarPlaceholder) setAvatarDisplay(avatarPlaceholder, null, '');
    document.getElementById('profileAvatarRemove').hidden = true;
}

// --- MEIN-PROFIL-FORMULAR ---

// `upsert` statt `update`: Direkt nach einer Einladung existiert noch keine
// profiles-Zeile fuer diese Person (siehe CLAUDE.md) - ein `update` auf eine
// nicht existierende Zeile aendert lautlos 0 Zeilen (kein Fehler, aber auch
// nichts gespeichert). `upsert` legt die Zeile beim ersten Speichern an.
// Blendet die schwebende Sichtbarkeits-Sprechblase bei einem Feld (z.B.
// Instagram/TikTok auf "Mein Profil") per Klick auf das Fragezeichen-Icon
// ein/aus - nur relevant auf Touch-Geraeten. Auf Geraeten mit echter Maus
// zeigt bereits reines Hover die Blase (siehe @media in components.css);
// dort soll ein Klick bewusst nichts tun, sonst koennte die Blase nach dem
// Wegbewegen der Maus haengen bleiben (Hover zeigt sie dann nicht mehr,
// die per Klick gesetzte Klasse aber schon).
function toggleFieldInfo(id) {
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const el = document.getElementById(id);
    if (el) el.classList.toggle('is-visible');
}

// Prueft, ob eine eingegebene URL wirklich zu einer der erlaubten Domains
// gehoert, nicht nur irgendeine gueltige URL ist - z.B. damit im Instagram-
// Feld nicht versehentlich ein TikTok- oder ein voellig anderer Link landet.
// "www."-Praefix wird ignoriert, `URL()` wirft bei nicht parsbaren Werten
// (z.B. Freitext ohne echtes URL-Format).
function hostMatchesAny(value, erlaubteHosts) {
    try {
        const host = new URL(value).hostname.toLowerCase().replace(/^www\./, '');
        return erlaubteHosts.includes(host);
    } catch {
        return false;
    }
}

// Schneidet das ausgewaehlte Bild zentriert auf ein Quadrat zu und
// verkleinert es auf 200x200px JPEG (~80% Qualitaet) - siehe Spec, deckt
// auch den groessten aktuellen Avatar-Anzeigeort (140px, Retina) komfortabel
// ab, ohne einen eigenen Zuschneide-Dialog zu brauchen.
async function resizeImageToJpeg(file) {
    const bitmap = await createImageBitmap(file);
    const seite = Math.min(bitmap.width, bitmap.height);
    const startX = (bitmap.width - seite) / 2;
    const startY = (bitmap.height - seite) / 2;

    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 200;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, startX, startY, seite, seite, 0, 0, 200, 200);

    return new Promise(resolve => {
        canvas.toBlob(resolve, 'image/jpeg', 0.8);
    });
}

// Archiviert das aktuelle Profilbild (falls vorhanden) unter der naechsten
// laufenden Nummer im selben avatars-Bucket, bevor es ueberschrieben oder
// geloescht wird (siehe supabase/014-profilbild-verlauf.sql) - reines
// Admin-Log, Mitglieder sehen profilbild_verlauf nicht. Gibt bei Erfolg
// bzw. wenn noch gar kein Bild existiert null zurueck, sonst das Error-Objekt
// des fehlgeschlagenen Schritts.
async function archiviereAltesProfilbild(userId) {
    const { data: profile } = await supabaseClient
        .from('profiles')
        .select('profilbild_url')
        .eq('id', userId)
        .single();
    if (!profile?.profilbild_url) return null;

    const { data: verlauf } = await supabaseClient
        .from('profilbild_verlauf')
        .select('nummer')
        .eq('profile_id', userId)
        .order('nummer', { ascending: false })
        .limit(1);
    const naechsteNummer = (verlauf?.[0]?.nummer || 0) + 1;
    const archivName = `${userId}-${naechsteNummer}.jpg`;

    const { error: copyError } = await supabaseClient.storage
        .from('avatars')
        .copy(`${userId}.jpg`, archivName);
    if (copyError) return copyError;

    const { data: { publicUrl } } = supabaseClient.storage.from('avatars').getPublicUrl(archivName);
    const { error: insertError } = await supabaseClient
        .from('profilbild_verlauf')
        .insert({ profile_id: userId, nummer: naechsteNummer, bild_url: publicUrl });
    return insertError || null;
}

async function handleAvatarFileSelected(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;

    const errorEl = document.getElementById('avatarError');
    errorEl.hidden = true;

    if (!file.type.startsWith('image/')) {
        errorEl.textContent = 'Bitte eine Bilddatei auswählen.';
        errorEl.hidden = false;
        return;
    }
    if (file.size > 10 * 1024 * 1024) {
        errorEl.textContent = 'Die Datei ist zu gross (max. 10 MB).';
        errorEl.hidden = false;
        return;
    }

    const { data: { user } } = await supabaseClient.auth.getUser();

    const archivFehler = await archiviereAltesProfilbild(user.id);
    if (archivFehler) {
        errorEl.textContent = 'Archivieren des alten Bilds fehlgeschlagen: ' + archivFehler.message;
        errorEl.hidden = false;
        return;
    }

    const blob = await resizeImageToJpeg(file);
    const dateiname = `${user.id}.jpg`;

    const { error: uploadError } = await supabaseClient.storage
        .from('avatars')
        .upload(dateiname, blob, { upsert: true, contentType: 'image/jpeg' });
    if (uploadError) {
        errorEl.textContent = 'Hochladen fehlgeschlagen: ' + uploadError.message;
        errorEl.hidden = false;
        return;
    }

    // Cache-Buster als Query-Parameter, damit ein neu hochgeladenes Foto
    // sofort angezeigt wird, statt dass der Browser die alte Version unter
    // derselben URL aus dem Cache zeigt.
    const { data: { publicUrl } } = supabaseClient.storage.from('avatars').getPublicUrl(dateiname);
    const url = `${publicUrl}?t=${Date.now()}`;

    const { error: dbError } = await supabaseClient
        .from('profiles')
        .update({ profilbild_url: url })
        .eq('id', user.id);
    if (dbError) {
        errorEl.textContent = 'Speichern fehlgeschlagen: ' + dbError.message;
        errorEl.hidden = false;
        return;
    }

    setAvatarDisplay(document.getElementById('profileAvatarPlaceholder'), url, '');
    document.getElementById('profileAvatarRemove').hidden = false;
    showToast('Gespeichert – für alle sichtbar.');
}

async function removeProfileAvatar() {
    const { data: { user } } = await supabaseClient.auth.getUser();

    const errorEl = document.getElementById('avatarError');
    errorEl.hidden = true;
    const archivFehler = await archiviereAltesProfilbild(user.id);
    if (archivFehler) {
        errorEl.textContent = 'Archivieren des alten Bilds fehlgeschlagen: ' + archivFehler.message;
        errorEl.hidden = false;
        return;
    }

    await supabaseClient.storage.from('avatars').remove([`${user.id}.jpg`]);
    await supabaseClient.from('profiles').update({ profilbild_url: null }).eq('id', user.id);

    const name = document.getElementById('profileName').value;
    setAvatarDisplay(document.getElementById('profileAvatarPlaceholder'), null, (name || document.getElementById('profileEmail').value).charAt(0).toUpperCase());
    document.getElementById('profileAvatarRemove').hidden = true;
    showToast('Foto entfernt.');
}

async function handleProfileSubmit(event) {
    event.preventDefault();
    const notice = document.getElementById('profileNotice');
    notice.hidden = true;

    const instagramInput = document.getElementById('profileInstagram');
    const tiktokInput = document.getElementById('profileTiktok');
    const instagramError = document.getElementById('instagramError');
    const tiktokError = document.getElementById('tiktokError');
    instagramError.hidden = true;
    tiktokError.hidden = true;

    let gueltig = true;
    if (instagramInput.value && !hostMatchesAny(instagramInput.value, ['instagram.com'])) {
        instagramError.textContent = 'Das sieht nicht nach einem Instagram-Link aus.';
        instagramError.hidden = false;
        gueltig = false;
    }
    if (tiktokInput.value && !hostMatchesAny(tiktokInput.value, ['tiktok.com', 'vm.tiktok.com'])) {
        tiktokError.textContent = 'Das sieht nicht nach einem TikTok-Link aus.';
        tiktokError.hidden = false;
        gueltig = false;
    }
    if (!gueltig) return false;

    const { data: { user } } = await supabaseClient.auth.getUser();
    const { error } = await supabaseClient.from('profiles').upsert({
        id: user.id,
        name: document.getElementById('profileName').value,
        email: document.getElementById('profileEmail').value,
        email_oeffentlich: document.getElementById('profileEmailShare').checked,
        instagram: instagramInput.value,
        tiktok: tiktokInput.value
    });
    if (error) {
        notice.textContent = 'Speichern fehlgeschlagen: ' + error.message;
        notice.hidden = false;
    } else {
        notice.hidden = true;
        showToast('Gespeichert!');
        if (currentProfileDraftKey) clearDraft(currentProfileDraftKey);
    }
    return false;
}

// --- PASSWORT ÄNDERN --- Supabase's `updateUser()` verlangt von sich aus
// keine erneute Eingabe des alten Passworts (eine gültige Session reicht) -
// das aktuelle Passwort wird hier deshalb zusätzlich per
// `signInWithPassword()` geprüft, bevor das neue gesetzt wird, damit
// "aktuelles Passwort" wie im Formular suggeriert wirklich verifiziert wird
// und nicht nur eine Formalität ist.
async function handlePasswordSubmit(event) {
    event.preventDefault();
    const notice = document.getElementById('passwordNotice');
    const alt = document.getElementById('oldPassword').value;
    const neu = document.getElementById('newPassword').value;
    const bestaetigung = document.getElementById('newPasswordConfirm').value;
    if (neu !== bestaetigung) {
        notice.textContent = 'Die neuen Passwörter stimmen nicht überein.';
        notice.hidden = false;
        return false;
    }
    const { data: { user } } = await supabaseClient.auth.getUser();
    const { error: verifyError } = await supabaseClient.auth.signInWithPassword({ email: user.email, password: alt });
    if (verifyError) {
        notice.textContent = 'Aktuelles Passwort ist falsch.';
        notice.hidden = false;
        return false;
    }
    const { error } = await supabaseClient.auth.updateUser({ password: neu });
    if (error) {
        notice.textContent = 'Fehler: ' + error.message;
        notice.hidden = false;
    } else {
        notice.hidden = true;
        showToast('Passwort geändert!');
        // Nach erfolgreichem Aendern die Felder wirklich leeren, nicht nur
        // die Erfolgsmeldung zeigen - sonst stehen die zuletzt getippten
        // Passwoerter (inkl. des jetzt alten) weiter unnoetig im Formular.
        document.getElementById('passwordForm').reset();
    }
    return false;
}

initAuthGate('profileLayout', loadOwnProfileIntoForm, clearProfileForm);
