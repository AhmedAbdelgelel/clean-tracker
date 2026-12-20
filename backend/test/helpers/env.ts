// Offline test environment: no real project is ever contacted (fetch is stubbed per test file).
process.env['SUPABASE_URL'] = 'https://offline.invalid';
process.env['SUPABASE_ANON_KEY'] = 'offline-anon-key';
process.env['APP_TIMEZONE'] = 'Africa/Cairo';
process.env['CORS_ORIGINS'] = 'http://localhost:5173';
process.env['LOG_LEVEL'] = 'silent';
process.env['DISABLE_RATE_LIMIT'] = '1';
