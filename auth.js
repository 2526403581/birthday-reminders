import { firebaseConfig } from "./firebase-config.js";

const authCard = document.getElementById("auth-card");
const modeButtons = document.getElementById("auth-mode-buttons");
const showSignupButton = document.getElementById("show-signup-button");
const showSigninButton = document.getElementById("show-signin-button");
const signupForm = document.getElementById("signup-form");
const signinForm = document.getElementById("signin-form");
const signupUsername = document.getElementById("signup-username");
const signupEmail = document.getElementById("signup-email");
const signupPassword = document.getElementById("signup-password");
const signinEmail = document.getElementById("signin-email");
const signinPassword = document.getElementById("signin-password");
const resetPasswordButton = document.getElementById("reset-password-button");
const verificationPanel = document.getElementById("verification-panel");
const verificationEmail = document.getElementById("verification-email");
const checkVerificationButton = document.getElementById("check-verification-button");
const resendVerificationButton = document.getElementById("resend-verification-button");
const pendingSignoutButton = document.getElementById("pending-signout-button");
const accountPanel = document.getElementById("account-panel");
const accountUsername = document.getElementById("account-username");
const accountEmail = document.getElementById("account-email");
const signoutButton = document.getElementById("signout-button");
const authStatus = document.getElementById("auth-status");
const birthdayApp = document.getElementById("birthday-app");

let auth = null;
let authApi = null;
let mode = "signup";

function setAuthStatus(message, state) {
  authStatus.textContent = message;
  if (state) authStatus.dataset.state = state;
  else delete authStatus.dataset.state;
}

function setFormsDisabled(disabled) {
  [showSignupButton, showSigninButton, ...signupForm.elements, ...signinForm.elements, resetPasswordButton]
    .forEach((element) => {
      element.disabled = disabled;
    });
}

function setMode(nextMode) {
  mode = nextMode;
  showSignupButton.setAttribute("aria-pressed", String(mode === "signup"));
  showSigninButton.setAttribute("aria-pressed", String(mode === "signin"));
  signupForm.hidden = mode !== "signup";
  signinForm.hidden = mode !== "signin";
  resetPasswordButton.hidden = mode !== "signin";
  setAuthStatus(mode === "signup"
    ? "Create an account to continue."
    : "Sign in with your verified account.");
}

function getErrorMessage(error) {
  const messages = {
    "auth/email-already-in-use": "That email already has an account. Sign in instead.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/invalid-credential": "The email or password is incorrect.",
    "auth/weak-password": "Choose a stronger password with at least 6 characters.",
    "auth/operation-not-allowed": "Email/password sign-in is not enabled in Firebase Authentication.",
    "auth/unauthorized-domain": "This website domain is not authorized in Firebase Authentication. Add it under Authentication settings.",
    "auth/too-many-requests": "Too many attempts. Wait a little while, then try again.",
    "auth/network-request-failed": "Could not reach Firebase. Check your internet connection and try again."
  };
  if (error && messages[error.code]) return messages[error.code];
  return error instanceof Error ? error.message : "An unexpected sign-in error occurred.";
}

function notifyBirthdayApp(user) {
  window.dispatchEvent(new CustomEvent("birthday-auth-change", {
    detail: { user: user && user.emailVerified ? user : null }
  }));
}

function renderAuthState(user) {
  const pendingVerification = Boolean(user && !user.emailVerified);
  const verified = Boolean(user && user.emailVerified);

  modeButtons.hidden = Boolean(user);
  signupForm.hidden = Boolean(user) || mode !== "signup";
  signinForm.hidden = Boolean(user) || mode !== "signin";
  resetPasswordButton.hidden = Boolean(user) || mode !== "signin";
  verificationPanel.hidden = !pendingVerification;
  accountPanel.hidden = !verified;
  birthdayApp.hidden = !verified;

  if (pendingVerification) {
    verificationEmail.textContent = user.email || "";
    setAuthStatus("Your account is created, but you must verify your email before using the app.");
  } else if (verified) {
    accountUsername.textContent = user.displayName || user.email || "Account";
    accountEmail.textContent = user.email || "";
    setAuthStatus("Email verified. You can use the birthday reminders.");
  } else {
    setMode(mode);
  }

  notifyBirthdayApp(verified ? user : null);
}

async function withBusyButton(button, action) {
  button.disabled = true;
  try {
    await action();
  } finally {
    button.disabled = false;
  }
}

showSignupButton.addEventListener("click", () => setMode("signup"));
showSigninButton.addEventListener("click", () => setMode("signin"));

signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!auth) return;
  const username = signupUsername.value.trim();
  if (!username) {
    setAuthStatus("Enter a username.", "error");
    signupUsername.focus();
    return;
  }

  const submitButton = signupForm.querySelector('button[type="submit"]');
  await withBusyButton(submitButton, async () => {
    setAuthStatus("Creating your account…");
    try {
      const credential = await authApi.createUserWithEmailAndPassword(
        auth,
        signupEmail.value.trim(),
        signupPassword.value
      );
      await authApi.updateProfile(credential.user, { displayName: username });
      await authApi.sendEmailVerification(credential.user);
      setAuthStatus(`Verification email sent to ${credential.user.email}. Check your inbox, then return here.`, "success");
    } catch (error) {
      setAuthStatus(getErrorMessage(error), "error");
    }
  });
});

signinForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!auth) return;
  const submitButton = signinForm.querySelector('button[type="submit"]');
  await withBusyButton(submitButton, async () => {
    setAuthStatus("Signing in…");
    try {
      await authApi.signInWithEmailAndPassword(auth, signinEmail.value.trim(), signinPassword.value);
    } catch (error) {
      setAuthStatus(getErrorMessage(error), "error");
    }
  });
});

resetPasswordButton.addEventListener("click", async () => {
  if (!auth) return;
  const email = signinEmail.value.trim();
  if (!email) {
    setAuthStatus("Enter your email address first, then choose Forgot password.", "error");
    signinEmail.focus();
    return;
  }
  await withBusyButton(resetPasswordButton, async () => {
    try {
      await authApi.sendPasswordResetEmail(auth, email);
      setAuthStatus("If an account exists for that email, Firebase will send a password-reset link.", "success");
    } catch (error) {
      setAuthStatus(getErrorMessage(error), "error");
    }
  });
});

checkVerificationButton.addEventListener("click", async () => {
  if (!auth || !auth.currentUser) return;
  await withBusyButton(checkVerificationButton, async () => {
    setAuthStatus("Checking your email verification…");
    try {
      await authApi.reload(auth.currentUser);
      renderAuthState(auth.currentUser);
      if (!auth.currentUser.emailVerified) {
        setAuthStatus("Your email is not verified yet. Open the link in the verification email and check again.");
      }
    } catch (error) {
      setAuthStatus(getErrorMessage(error), "error");
    }
  });
});

resendVerificationButton.addEventListener("click", async () => {
  if (!auth || !auth.currentUser) return;
  await withBusyButton(resendVerificationButton, async () => {
    try {
      await authApi.sendEmailVerification(auth.currentUser);
      setAuthStatus(`A new verification email was sent to ${auth.currentUser.email}.`, "success");
    } catch (error) {
      setAuthStatus(getErrorMessage(error), "error");
    }
  });
});

async function signOut() {
  if (!auth) return;
  try {
    await authApi.signOut(auth);
  } catch (error) {
    setAuthStatus(getErrorMessage(error), "error");
  }
}

pendingSignoutButton.addEventListener("click", signOut);
signoutButton.addEventListener("click", signOut);

async function initializeAuthentication() {
  setFormsDisabled(true);
  setAuthStatus("Connecting to secure sign-in…");
  try {
    const [{ initializeApp }, authModule] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js")
    ]);
    const app = initializeApp(firebaseConfig);
    auth = authModule.getAuth(app);
    authApi = authModule;
    setMode("signup");
    authModule.onAuthStateChanged(
      auth,
      (user) => {
        renderAuthState(user);
        setFormsDisabled(false);
      },
      (error) => setAuthStatus(getErrorMessage(error), "error")
    );
  } catch (error) {
    authCard.dataset.state = "error";
    setAuthStatus(`Could not connect to Firebase sign-in: ${getErrorMessage(error)}`, "error");
  }
}

initializeAuthentication();
