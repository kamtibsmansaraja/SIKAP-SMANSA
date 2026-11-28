(function () {
    const FALLBACK_URL = 'https://jtuxjabktrlcduepkpkx.supabase.co';
    const FALLBACK_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp0dXhqYWJrdHJsY2R1ZXBrcGt4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgxMzkzMjUsImV4cCI6MjEwMzcxNTMyNX0.D8vHap0QKHHOotmzm7z10fzg3ui6r3v8wFl3EpHJVpw';

    const readRuntimeValue = (...keys) => {
        const sources = [window, globalThis];
        for (const source of sources) {
            if (!source) continue;
            for (const key of keys) {
                const value = source[key];
                if (typeof value === 'string' && value.trim()) {
                    return value.trim();
                }
            }
        }
        return '';
    };

    const url = readRuntimeValue('SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', '__NEXT_PUBLIC_SUPABASE_URL') || FALLBACK_URL;
    const anonKey = readRuntimeValue(
        'SUPABASE_ANON_KEY',
        'SUPABASE_PUBLISHABLE_KEY',
        'NEXT_PUBLIC_SUPABASE_ANON_KEY',
        'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
        '__NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'
    ) || FALLBACK_ANON_KEY;

    window.SUPABASE_URL = url;
    window.SUPABASE_ANON_KEY = anonKey;
    window.SUPABASE_PUBLISHABLE_KEY = anonKey;
    window.NEXT_PUBLIC_SUPABASE_URL = url;
    window.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = anonKey;

    if (window.supabase && typeof window.supabase.createClient === 'function') {
        window.supabaseClient = window.supabase.createClient(url, anonKey, {
            auth: {
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true
            }
        });
        window.SupabaseClient = window.supabaseClient;
    }
})();
