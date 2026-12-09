import { Auth0Provider, useAuth0 } from "@auth0/auth0-react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const origin = window.location.origin;

function App() {
  const { isLoading, isAuthenticated, error, user, loginWithRedirect, logout, getAccessTokenSilently } =
    useAuth0();
  const [verification, setVerification] = useState("Verificando acceso a la API…");
  const [loginFailed, setLoginFailed] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    const controller = new AbortController();

    async function verifyAccess() {
      try {
        const token = await getAccessTokenSilently();
        const response = await fetch("/api/v1/me", {
          method: "PUT",
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!response.ok) {
          setVerification(`FastAPI respondió con el código ${response.status}.`);
          return;
        }
        const identity = await response.json();
        setVerification(identity.sub === user?.sub && typeof identity.sub === "string"
          ? "Tu perfil está listo."
          : "FastAPI devolvió una identidad inesperada.");
      } catch {
        if (!controller.signal.aborted) setVerification("No se pudo verificar el acceso a FastAPI.");
      }
    }

    void verifyAccess();
    return () => controller.abort();
  }, [getAccessTokenSilently, isAuthenticated, user?.sub]);

  return (
    <main>
      <h1>appResume</h1>
      {isLoading ? <p role="status">Cargando sesión…</p> : isAuthenticated ? (
        <>
          <h2>{user?.name ?? "Sesión iniciada"}</h2>
          <p role="status">{verification}</p>
          <button onClick={() => void logout({ logoutParams: { returnTo: origin } })}>
            Cerrar sesión
          </button>
        </>
      ) : (
        <>
          <h2>Inicia sesión</h2>
          {(error || loginFailed) && <p role="alert">No se pudo iniciar sesión. Inténtalo de nuevo.</p>}
          <button onClick={() => {
            setLoginFailed(false);
            void loginWithRedirect({
              authorizationParams: { connection: "google-oauth2" },
            }).catch(() => setLoginFailed(true));
          }}>
            Continuar con Google
          </button>
        </>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <Auth0Provider
    domain="dev-tlvdhj5hc53w4tzj.ca.auth0.com"
    clientId="sVYxDjDOSmpiy24H5DijDpZyfisawu4X"
    authorizationParams={{ redirect_uri: origin, audience: "https://api.appresume.local" }}
  >
    <App />
  </Auth0Provider>,
);
