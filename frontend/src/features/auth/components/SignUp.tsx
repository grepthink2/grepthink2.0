/**
 * SignUp Component
 * 
 * This component handles the email-based user registration process.
 * It provides a form for users to enter their email and password,
 * with password visibility toggle functionality and password confirmation.
 *
 * With email confirmation on, `signUp` returns no session: the form gives way to a "check your
 * email" panel, and the link it sent finishes the account (AuthConfirm or AuthCallback, then
 * `/complete-profile`). With it off, the session comes back at once and the details step follows.
 */
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/lib/auth';
import { api, ApiError, type ApiInstitution } from '@/lib/api';
import { fetchInstitutions } from '@/lib/institutions';
import { isSchoolEmail } from '@/lib/schoolEmail';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import './SignUp.scss';
import eyeIcon from '@assets/ph_eye.svg?url';
import eyeSlashIcon from '@assets/eye-slash.svg?url';
import googleIcon from '@assets/google.svg?url';
import arrowIcon from '@assets/Arrow.svg?url';

interface SignUpProps {
  userType?: 'instructor' | 'student';
  embedded?: boolean;
  onAccountCreated?: (email: string) => void;
}

/** How long a submit waits for the schools list before it lets the backend decide. */
const SCHOOLS_LIST_WAIT_MS = 3_000;

/** How long Resend stays disabled after a press. */
const RESEND_WAIT_SECONDS = 60;

/** Where the confirmation link returns when the dashboard's template is Supabase's default. */
function confirmationRedirect(): string {
  return `${window.location.origin}/auth/callback?source=signup`;
}

/** create-user's answer when the profile row is already there, the only refusal sign-up accepts. */
function isProfileAlreadyCreated(err: unknown): boolean {
  return err instanceof ApiError && err.status === 409 && err.detail === 'Profile already exists for this user';
}

/**
 * The schools list for the submit's school-email check: `[]` (unknown) when it could not load or
 * takes longer than `SCHOOLS_LIST_WAIT_MS`, so a slow list never holds up signing up.
 */
async function schoolsListForSubmit(): Promise<ApiInstitution[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const giveUp = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), SCHOOLS_LIST_WAIT_MS);
  });
  try {
    return (await Promise.race([fetchInstitutions(), giveUp])) ?? [];
  } finally {
    clearTimeout(timer);
  }
}

const SignUp: React.FC<SignUpProps> = ({ userType, embedded = false, onAccountCreated }) => {
  const navigate = useNavigate();
  const { getToken } = useAuth();
  
  // State to toggle password visibility
  const [showPassword, setShowPassword] = React.useState(false);
  
  // State to manage form inputs
  const [formData, setFormData] = React.useState({
    email: '',
    password: '',
    confirmPassword: ''
  });
  
  // State for error handling and loading
  const [error, setError] = React.useState<string>('');
  const [isLoading, setIsLoading] = React.useState(false);

  // The address a confirmation link went to: set, the "check your email" panel replaces the form.
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const [resendError, setResendError] = React.useState('');
  const [resendSecondsLeft, setResendSecondsLeft] = React.useState(0);
  // A resend went out: the status line announces the wait, then that Resend is back.
  const [resent, setResent] = React.useState(false);

  // Ask for the schools list while the form is filled in, so the submit rarely waits for it.
  React.useEffect(() => {
    void fetchInstitutions();
  }, []);

  // Count Resend's wait down a second at a time, while there is one.
  const resendWaiting = resendSecondsLeft > 0;
  React.useEffect(() => {
    if (!resendWaiting) return;
    const timer = setInterval(() => setResendSecondsLeft((left) => Math.max(0, left - 1)), 1_000);
    return () => clearInterval(timer);
  }, [resendWaiting]);

  const handleResend = async () => {
    if (!sentTo) return;
    setResendError('');
    setResent(false);
    setResendSecondsLeft(RESEND_WAIT_SECONDS);
    try {
      const { error: resendFailure } = await supabase.auth.resend({
        type: 'signup',
        email: sentTo,
        options: { emailRedirectTo: confirmationRedirect() },
      });
      if (resendFailure) setResendError(resendFailure.message);
      else setResent(true);
    } catch (err: unknown) {
      setResendError(err instanceof Error ? err.message : 'Could not send the link. Please try again.');
    }
  };

  const handleStartOver = () => {
    setSentTo(null);
    setResendError('');
    setResent(false);
    setResendSecondsLeft(0);
    setFormData({ email: '', password: '', confirmPassword: '' });
    setError('');
  };

  // Handler for form input changes
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    // Clear any previous errors when user starts typing
    setError('');
  };

  // Handler for Google sign-up
  const handleGoogleSignUp = async () => {
    setIsLoading(true);
    setError('');
    
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          // source=signup tells AuthCallback to route first-time Google
          // users to /select so they can pick student/instructor.
          redirectTo: `${window.location.origin}/auth/callback?source=signup`,
        },
      });

      if (oauthError) {
        throw oauthError;
      }
    } catch (error: unknown) {
      console.error('Google sign up error:', error);
      setError('Google sign up failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  // Handler for form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    // Basic validation
    if (formData.password !== formData.confirmPassword) {
      setError('Passwords do not match');
      setIsLoading(false);
      return;
    }

    if (formData.password.length < 8) {
      setError('Password must be at least 8 characters');
      setIsLoading(false);
      return;
    }

    // If signing up with a school email, check it isn't already claimed as
    // another account's verified edu_email before creating the auth account.
    // Any .edu address is one without the schools list; for other addresses the
    // list decides (fetched when the form opened). A list that could not load,
    // or has not answered within three seconds, lets signup continue: the
    // backend still checks the address when the profile is created.
    const signingUpWithSchoolEmail =
      isSchoolEmail(formData.email, []) ||
      isSchoolEmail(formData.email, await schoolsListForSubmit());
    if (signingUpWithSchoolEmail) {
      const checkData = await api.checkEmail(formData.email);
      if (checkData && !checkData.available) {
        setError('This school email is already linked to another account.');
        setIsLoading(false);
        return;
      }
    }

    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: formData.email,
        password: formData.password,
        options: {
          emailRedirectTo: confirmationRedirect(),
          data: {
            role: userType,
          },
        },
      });

      if (signUpError) {
        throw signUpError;
      }

      if (!data.user) {
        setError('Failed to create account. Please try again.');
        setIsLoading(false);
        return;
      }

      // Confirmation is on: the account waits for its link. An address that already has an
      // account comes back the same way (no identities, nothing sent), and gets the same panel,
      // so the form never tells anyone whether an address is taken.
      if (!data.session || data.user.identities?.length === 0) {
        setSentTo(formData.email);
        return;
      }

      const token = data.session?.access_token || (await getToken());
      if (!token) {
        setError('Failed to retrieve auth token. Please try again.');
        setIsLoading(false);
        return;
      }

      // Create the profile row. "Profile already exists" means the sign-up trigger made the row
      // first and create-user has filled in what it adds (the school email): that is success.
      // Any other refusal (a token and body that disagree, a school email another account
      // holds, a server failure) stops here with the backend's reason, so nobody goes on to the
      // details step with a profile that may be incomplete.
      try {
        await api.createUser({
          userId: data.user.id,
          email: formData.email,
          userType: userType || 'student',
        });
      } catch (syncError) {
        if (!isProfileAlreadyCreated(syncError)) throw syncError;
      }

      if (onAccountCreated) {
        onAccountCreated(formData.email);
      } else {
        navigate('/app');
      }
    } catch (err: unknown) {
      console.error('Signup error:', err);
      setError(err instanceof Error ? err.message : 'Failed to create account. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  // Handler for login page navigation
  const handleLogin = () => {
    navigate('/login');
  };

  // Determine header text based on user type
  const headerText = userType === 'instructor' 
    ? 'Create an Instructor Account' 
    : userType === 'student' 
    ? 'Create a Student Account'
    : 'Create an Account';

  if (sentTo) {
    return (
      <div className={embedded ? 'embeddedWrapper' : 'pageWrapper'}>
        <div className="container checkEmail">
          <h1 className="header">Check your email</h1>
          <p className="subtext">
            We sent a link to <strong>{sentTo}</strong>. Open it on any device to finish creating
            your account.
          </p>
          {resendError && (
            <Alert tone="error" className="checkEmail__alert">
              {resendError}
            </Alert>
          )}
          {/* Changes only when the wait starts and ends, not every second. */}
          <p className="gt-visually-hidden" role="status" aria-live="polite">
            {resent
              ? resendWaiting
                ? `Confirmation link sent. You can resend in ${RESEND_WAIT_SECONDS} seconds.`
                : 'You can resend the link now.'
              : ''}
          </p>
          <Button
            size="lg"
            fullWidth
            disabled={resendSecondsLeft > 0}
            onClick={() => void handleResend()}
          >
            {resendSecondsLeft > 0 ? `Resend in ${resendSecondsLeft} s` : 'Resend the link'}
          </Button>
          <div className="checkEmail__links">
            <Button variant="ghost" size="sm" onClick={handleStartOver}>
              Wrong address? Start over
            </Button>
            <Button variant="ghost" size="sm" onClick={handleLogin}>
              Back to login
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={embedded ? 'embeddedWrapper' : 'pageWrapper'}>
      <div className="container">
        {/* Header Section */}
        <h1 className="header">{headerText}</h1>
        <p className="subtext">Just a few details to get started</p>

        {/* Registration Form */}
        <form onSubmit={handleSubmit} className="signupForm">
          {/* Error Message Display */}
          {error && <div className="error" role="alert">{error}</div>}

          {/* Email Input Field */}
          <div className="formGroup">
            <label htmlFor="email">Email</label>
            <input
              type="email"
              id="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              required
            />
          </div>

          {/* Password Input Field with Toggle Visibility */}
          <div className="formGroup">
            <label htmlFor="password">Password</label>
            <div className="passwordInputContainer">
              <input
                type={showPassword ? "text" : "password"}
                id="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                required
              />
              <button
                type="button"
                className="eyeToggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                <img
                  src={showPassword ? eyeSlashIcon : eyeIcon}
                  alt=""
                  className="eyeIcon"
                />
              </button>
            </div>
          </div>

          {/* Confirm Password Input Field with Toggle Visibility */}
          <div className="formGroup">
            <label htmlFor="confirmPassword">Confirm Password</label>
            <div className="passwordInputContainer">
              <input
                type={showPassword ? "text" : "password"}
                id="confirmPassword"
                name="confirmPassword"
                value={formData.confirmPassword}
                onChange={handleChange}
                required
              />
              <button
                type="button"
                className="eyeToggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                <img
                  src={showPassword ? eyeSlashIcon : eyeIcon}
                  alt=""
                  className="eyeIcon"
                />
              </button>
            </div>
          </div>

          <button 
            type="submit" 
            className="buttonRectangle"
            disabled={isLoading}
          >
            {isLoading ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        {/* Alternative Authentication Options */}
        <div className="divider">
          <div className="dividerLine"></div>
          <div className="dividerText">Or</div>
          <div className="dividerLine"></div>
        </div>

        {/* Google Sign-Up Button */}
        <button 
          className="authButton"
          onClick={handleGoogleSignUp}
          disabled={isLoading}
          type="button"
        >
          <img src={googleIcon} alt="Google" className="buttonIcon" />
          Sign Up with Google
        </button>

        {/* Login Section */}
        <div className="loginSection">
          <span className="loginText">Already have an account?</span>
          <button type="button" className="signUpLoginLink" onClick={handleLogin}>
            Login
            <img src={arrowIcon} alt="" className="arrowIcon" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default SignUp; 