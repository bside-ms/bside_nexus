declare namespace NodeJS {
    export interface ProcessEnv {
        DATABASE_URL: string;

        AUTH_URL: string;
        AUTH_SECRET: string;

        KEYCLOAK_URL: string;
        KEYCLOAK_REALM: string;
        KEYCLOAK_API_USER: string;
        KEYCLOAK_API_PASS: string;
        KEYCLOAK_CLIENT_ID: string;
        KEYCLOAK_CLIENT_SECRET: string;

        NEXUS_ENVIRONMENT?: string;

        MATTERMOST_URL: string;
        MATTERMOST_AUTH_TOKEN: string;
        MATTERMOST_TEST_CHANNEL_ID?: string;
        MATTERMOST_TEST_USERS?: string;

        SUPPORT_EMAIL?: string;

        SMTP_HOST?: string;
        SMTP_PORT?: string;
        SMTP_SECURE?: string;
        SMTP_USER?: string;
        SMTP_PASSWORD?: string;
        MAIL_FROM?: string;
        MAIL_TEST_RECIPIENT?: string;
        MAIL_TEST_ADDRESSES?: string;

        PDF_DOCX_ENABLED?: string;
        PDF_TIMEOUT_MS?: string;

        NEXTCLOUD_URL?: string;
        NEXTCLOUD_USER?: string;
        NEXTCLOUD_APP_PASSWORD?: string;
        NEXTCLOUD_KEY_FOLDER?: string;

        NEXT_PUBLIC_BASE_PATH?: string;
    }
}
