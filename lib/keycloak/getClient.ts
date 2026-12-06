import KeycloakAdminClient from '@keycloak/keycloak-admin-client';

let adminClient: KeycloakAdminClient | null = null;
let pendingLogin: Promise<KeycloakAdminClient> | null = null;

const login = async (): Promise<KeycloakAdminClient> => {
    const client = new KeycloakAdminClient({
        baseUrl: `${process.env.KEYCLOAK_URL}auth`,
        realmName: process.env.KEYCLOAK_REALM,
    });

    await client.auth({
        clientId: process.env.KEYCLOAK_CLIENT_ID,
        clientSecret: process.env.KEYCLOAK_CLIENT_SECRET,
        username: process.env.KEYCLOAK_API_USER,
        password: process.env.KEYCLOAK_API_PASS,
        grantType: 'password',
    });

    adminClient = client;
    return client;
};

// The session behind the refresh token ends after the realm's SSO max lifespan (7 days).
const getKeycloakClient = async (): Promise<KeycloakAdminClient> => {
    if (adminClient !== null) {
        try {
            if (!adminClient.isRefreshTokenExpired()) {
                // Refreshes the access token if needed, throws if Keycloak rejects the refresh token.
                await adminClient.getAccessToken();
                return adminClient;
            }
        } catch {
            // Log in again below.
        }
        adminClient = null;
    }

    pendingLogin ??= login().finally(() => {
        pendingLogin = null;
    });

    return pendingLogin;
};

export default getKeycloakClient;
