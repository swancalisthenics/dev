// Supabase-Client: einmalig hier initialisiert (URL + Public-Key aus dem
// Supabase-Dashboard, "homepage"-Projekt), von main.js/mitglieder.js
// wiederverwendet, sobald die jeweilige "echte Version" (siehe CLAUDE.md,
// Abschnitt "Demo- vs. echte Version") aktiviert wird. Der Public-Key ist
// bewusst nicht geheim - er landet immer im Frontend, der eigentliche
// Datenschutz laeuft ueber Row-Level-Security in der Datenbank
// (supabase/schema.sql), nicht ueber Geheimhaltung dieses Keys.
const SUPABASE_URL = 'https://auffdqkkeempnaygdtrl.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ft09qDi0crW5FgUk-LA4Ig_J7C_6rRQ';

const SUPABASE_CDN_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
// Standard-Speicherort der Session in supabase-js: sb-<projekt-ref>-auth-token
const SUPABASE_SESSION_KEY = 'sb-auffdqkkeempnaygdtrl-auth-token';

// Bleibt undefined, bis die Bibliothek geladen ist. Bewusst var (nicht const),
// damit der Client auch nachtraeglich gesetzt werden kann und die bestehenden
// typeof-Pruefungen in main.js weiter funktionieren.
var supabaseClient;

// Supabase-js ist rund 220 KB JavaScript, gebraucht wird es aber nur fuer
// Login und Mitgliederbereich. Mitgliederseiten (und verein.html mit seinen
// Login-Balken) binden die Bibliothek weiterhin per <script> ein, alle
// anderen Seiten laden sie erst bei Bedarf ueber ladeSupabase().
let supabaseLadeVersprechen = null;
const supabaseBereitCallbacks = [];

// Ruft callback auf, sobald der Client existiert - sofort, falls er schon
// geladen ist, sonst spaeter (z.B. nach dem Oeffnen des Login-Modals).
function supabaseBereit(callback) {
    if (supabaseClient) callback(supabaseClient);
    else supabaseBereitCallbacks.push(callback);
}

function ladeSupabase() {
    if (supabaseLadeVersprechen) return supabaseLadeVersprechen;
    supabaseLadeVersprechen = new Promise((resolve, reject) => {
        function erstelleClient() {
            supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
            supabaseBereitCallbacks.splice(0).forEach(callback => callback(supabaseClient));
            resolve(supabaseClient);
        }
        if (window.supabase) {
            erstelleClient();
            return;
        }
        const script = document.createElement('script');
        script.src = SUPABASE_CDN_URL;
        script.onload = erstelleClient;
        script.onerror = () => {
            // Beim naechsten Versuch (z.B. erneutes Absenden) nochmal laden
            supabaseLadeVersprechen = null;
            script.remove();
            reject(new Error('Verbindung zum Server fehlgeschlagen. Bitte versuche es nochmal.'));
        };
        document.head.appendChild(script);
    });
    return supabaseLadeVersprechen;
}

// Sofort laden, wenn die Bibliothek schon per <script> da ist, eine
// gespeicherte Anmeldung existiert (Profil-Icon soll den Login zeigen) oder
// die Seite ueber einen Einladungs-/Recovery-Link geoeffnet wurde (Token bzw.
// Fehler im Hash, siehe checkAuthUrlError() in main.js).
function brauchtSupabaseSofort() {
    if (window.supabase) return true;
    try {
        if (localStorage.getItem(SUPABASE_SESSION_KEY)) return true;
    } catch (e) {
        // localStorage gesperrt (z.B. strenger Privatmodus) - dann gibt es
        // auch keine gespeicherte Session
    }
    return /access_token=|error=/.test(location.hash) || /[?&]code=/.test(location.search);
}

if (brauchtSupabaseSofort()) {
    ladeSupabase().catch(() => {});
}
