<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    // Local AI for the assistant (embeddings run on our own server).
    'ollama' => [
        'url' => env('OLLAMA_URL', 'http://127.0.0.1:11434'),
        'embed_model' => env('OLLAMA_EMBED_MODEL', 'bge-m3'),
        // Limit CPU use so the website stays responsive while embedding.
        'num_thread' => (int) env('OLLAMA_NUM_THREAD', 2),
        'timeout' => (int) env('OLLAMA_TIMEOUT', 120),
        // Chat model that turns assistant questions into report requests.
        // Empty = off: the terminal then uses its built-in rules.
        'chat_model' => env('OLLAMA_CHAT_MODEL', ''),
        'chat_timeout' => (int) env('OLLAMA_CHAT_TIMEOUT', 60),
        'chat_num_thread' => (int) env('OLLAMA_CHAT_NUM_THREAD', 2),
        'chat_keep_alive' => env('OLLAMA_CHAT_KEEP_ALIVE', '30m'),
    ],

    // The tax service's e-invoicing. Its login service may only answer Armenian
    // addresses; EINVOICE_LOGIN_URL can point to a relay in Armenia.
    'einvoice' => [
        'login_url' => env('EINVOICE_LOGIN_URL', 'https://ews.taxservice.am/taxsystem-fe-ws/taxpayer/loginService'),
    ],

    // The tax service's electronic cash register (e-ՀԴՄ) web service. It only
    // accepts the IP registered for the register, with its client certificate.
    // The test system is on the tax service's internal network.
    // "Խնդրի գրանցում" tickets go to this bot's chat (a group or a person).
    // Send /chatid to the bot to learn the chat id.
    'support_telegram' => [
        'token' => env('SUPPORT_TELEGRAM_BOT_TOKEN'),
        'chat_id' => env('SUPPORT_TELEGRAM_CHAT_ID'),
        'webhook_secret' => env('SUPPORT_TELEGRAM_WEBHOOK_SECRET'),
    ],

    // The terminal's own bot: reminders to users who have not used the terminal
    // for some working days, and a summary to the company's responsible person.
    // Users connect it themselves from the terminal's home page.
    'terminal_telegram' => [
        'token' => env('TERMINAL_TELEGRAM_BOT_TOKEN'),
        'username' => env('TERMINAL_TELEGRAM_BOT_USERNAME'),
        'webhook_secret' => env('TERMINAL_TELEGRAM_WEBHOOK_SECRET'),
    ],

    // Google Business Profile "write a review" link, offered when a ticket is solved.
    // Empty = no review request in the emails.
    'google_review_url' => env('GOOGLE_REVIEW_URL', 'https://search.google.com/local/writereview?placeid=ChIJY3DpMAC9akARaOAQojxdQtE'),

    // The page on flexit.am that holds the support portal (links in emails).
    'support_portal' => [
        'url' => env('SUPPORT_PORTAL_URL', 'https://flexit.am/arm/1c-cragir-xndir/'),
    ],

    'ehdm' => [
        'live_url' => env('EHDM_LIVE_URL', 'https://ecrm.taxservice.am/taxsystem-rs-vcr'),
        'test_url' => env('EHDM_TEST_URL', 'https://10.3.14.123:447'),
        // The tax service's CA root (ca_645b34a4865e7.crt) as a file path; empty = system CAs.
        'ca_file' => env('EHDM_CA_FILE', ''),
        'test_verify' => (bool) env('EHDM_TEST_VERIFY', false),
    ],

    // Local translator for the assistant (tools/translator). Empty URL = off.
    'translator' => [
        'url' => env('TRANSLATOR_URL', ''),
        'timeout' => (int) env('TRANSLATOR_TIMEOUT', 600),
    ],

    'assistant' => [
        // Chunks scoring below this (cosine similarity, 0..1) are not shown as
        // answers; bge-m3 gives roughly 0.55+ for related text.
        'min_score' => (float) env('ASSISTANT_MIN_SCORE', 0.5),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
