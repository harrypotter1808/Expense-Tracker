const authForm = document.getElementById('auth-form');
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const authBtn = document.getElementById('auth-btn');
const toggleBtn = document.getElementById('auth-toggle-btn');
const authSubtitle = document.getElementById('auth-subtitle');
const switchText = document.getElementById('auth-switch-text');
const errorMsg = document.getElementById('auth-error-msg');

let isLogin = true;

// Check if already logged in
if (localStorage.getItem('token')) {
    window.location.href = '/';
}

toggleBtn.addEventListener('click', () => {
    isLogin = !isLogin;
    errorMsg.style.display = 'none';

    if (isLogin) {
        authBtn.innerText = 'Log In';
        authSubtitle.innerText = 'Sign in to continue';
        switchText.innerText = "Don't have an account?";
        toggleBtn.innerText = 'Sign Up';
    } else {
        authBtn.innerText = 'Sign Up';
        authSubtitle.innerText = 'Create a new account';
        switchText.innerText = 'Already have an account?';
        toggleBtn.innerText = 'Log In';
    }
});

authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorMsg.style.display = 'none';

    const username = usernameInput.value;
    const password = passwordInput.value;

    const endpoint = isLogin ? '/api/auth/login' : '/api/auth/register';

    try {
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });

        const data = await res.json();

        if (data.success) {
            localStorage.setItem('token', data.token);
            localStorage.setItem('username', data.username);
            window.location.href = '/';
        } else {
            errorMsg.innerText = Array.isArray(data.error) ? data.error[0] : data.error;
            errorMsg.style.display = 'block';
        }
    } catch (err) {
        errorMsg.innerText = 'A server error occurred, please try again.';
        errorMsg.style.display = 'block';
    }
});
