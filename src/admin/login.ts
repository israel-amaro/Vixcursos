const form = document.getElementById('loginForm') as HTMLFormElement;
const message = document.getElementById('statusMsg')!;
const button = document.getElementById('submitBtn') as HTMLButtonElement;
const email = document.getElementById('username') as HTMLInputElement;
const password = document.getElementById('password') as HTMLInputElement;
let demo: boolean | undefined;
let submitting = false;

const show = (text: string, error = false) => {
  message.textContent = text;
  message.className = error ? 'status error' : 'status';
};
const destination = () => demo ? '/admin/indicadores.html' : '/admin/menu.html';
async function identifyEnvironment() {
  const response = await fetch('/api/configuracoes-public', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('Não foi possível identificar o ambiente. Recarregue a página.');
  demo = (await response.json()).demonstracao === true;
  if (demo) {
    document.getElementById('loginHelp')!.textContent = 'Use o código temporário gerado no computador da apresentação com npm run demo:acesso.';
    document.getElementById('emailField')!.hidden = true;
    email.required = false;
    email.disabled = true;
    document.getElementById('passwordLabel')!.textContent = 'Código de acesso à demonstração';
    password.autocomplete = 'one-time-code';
  }
}

async function firebaseToken() {
  const [{ getAuth, inMemoryPersistence, setPersistence, signInWithEmailAndPassword, signOut }, { firebaseApp }] =
    await Promise.all([import('firebase/auth'), import('../lib/firebase')]);
  const auth = getAuth(firebaseApp);
  try {
    await setPersistence(auth, inMemoryPersistence);
    const credential = await signInWithEmailAndPassword(auth, email.value.trim(), password.value);
    return await credential.user.getIdToken();
  } finally { await signOut(auth).catch(() => {}); }
}

const messages: Record<string, string> = {
  'auth/invalid-credential': 'Confira o e-mail e a senha e tente novamente.',
  'auth/user-not-found': 'Confira o e-mail e a senha e tente novamente.',
  'auth/wrong-password': 'Confira o e-mail e a senha e tente novamente.',
  'auth/invalid-email': 'Informe um e-mail válido.',
  'auth/user-disabled': 'Esta conta foi desativada. Procure o administrador.',
  'auth/too-many-requests': 'Muitas tentativas de acesso. Aguarde um pouco e tente novamente.',
  'auth/network-request-failed': 'Não foi possível conectar. Confira sua conexão e tente novamente.',
};
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submitting) return;
  submitting = true;
  button.disabled = true;
  password.removeAttribute('aria-invalid');
  show('Entrando…');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (demo === undefined) await identifyEnvironment();
    const idToken = demo ? password.value.trim() : await Promise.race([
      firebaseToken(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Tempo de conexão esgotado. Tente novamente.')), 20000); })
    ]);
    const response = await fetch('/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }), signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401) password.setAttribute('aria-invalid', 'true');
      throw new Error(demo && response.status === 401 ? 'Código inválido ou expirado. Gere outro código e tente novamente.' : data.error || 'Não foi possível iniciar a sessão.');
    }
    show('Abrindo o painel…');
    window.location.replace(destination());
  } catch (error) {
    const failure = error as Error & { code?: string };
    show(messages[failure.code || ''] || (failure.code ? 'Não foi possível entrar. Tente novamente mais tarde.' : failure.message || 'Não foi possível entrar.'), true);
  } finally {
    clearTimeout(timer);
    password.value = '';
    submitting = false;
    button.disabled = false;
  }
});

button.disabled = true;
identifyEnvironment().then(async () => {
  const response = await fetch('/api/admin/me', { signal: AbortSignal.timeout(10000) });
  if (response.ok && !submitting) window.location.replace(destination());
}).catch(() => show('Falha ao carregar o acesso. Recarregue a página para tentar novamente.', true))
  .finally(() => { button.disabled = false; });
