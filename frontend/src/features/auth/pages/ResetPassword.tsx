/**
 * ResetPassword Component
 * 
 * This component handles the password reset functionality.
 * It provides a form for users to enter and confirm their new password.
 */
import React from 'react';
import { useNavigate } from 'react-router';
import { supabase } from '@/lib/supabaseClient';
import './ResetPassword.scss';
import GradientBackgroundWrapper from '@features/auth/components/GradientBackGroundWrapper';
import { FormError, type FormFailure } from '@features/auth/components/FormError';
import { Fold } from '@/components/Fold/Fold';
import { PasswordField } from '@/components/PasswordField/PasswordField';

const NO_SESSION: FormFailure = { message: 'No reset session found. Please open the reset link from your email.' };

const CHECK_FAILED: FormFailure = {
  message: "We couldn't check your reset link. Reload the page, or open the link from your email again.",
};

const ResetPassword: React.FC = () => {
  const navigate = useNavigate();
  const [canReset, setCanReset] = React.useState(false);
  const [checkingSession, setCheckingSession] = React.useState(true);
  const [checkFailed, setCheckFailed] = React.useState(false);

  React.useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setCanReset(!!data.session);
      setCheckingSession(false);
    }, () => {
      if (!mounted) return;
      setCheckFailed(true);
      setCheckingSession(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') {
        setCanReset(!!session);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // One state for both fields: either eye shows and hides the two together.
  const [shown, setShown] = React.useState(false);
  // State to manage form inputs
  const [formData, setFormData] = React.useState({
    password: '',
    confirmPassword: ''
  });
  // State for error handling and loading
  const [error, setError] = React.useState<FormFailure | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    // Clear any previous errors when user starts typing
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    if (formData.password !== formData.confirmPassword) {
      setError({ message: 'Passwords do not match' });
      setIsLoading(false);
      return;
    }

    try {
      if (!canReset) {
        setError({ message: 'No password reset session found. Please open the reset link from your email.' });
        setIsLoading(false);
        return;
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: formData.password,
      });

      if (updateError) {
        throw updateError;
      }

      await supabase.auth.signOut();
      navigate('/login');
    } catch (err: unknown) {
      console.error('Reset password error:', err);
      setError({ message: err instanceof Error ? err.message : 'Failed to reset password. Please try again.' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogin = () => {
    navigate('/login');
  };

  return (
    <>
      <GradientBackgroundWrapper />
      <div className="pageWrapper">
        <div className="container">
          {/* Header Section */}
          <h1 className="header">Reset your Password</h1>
          <p className="subtext">Enter and confirm your new password.</p>

          <Fold open={checkingSession}>
            <div className="subtext">Checking reset link...</div>
          </Fold>
          <FormError failure={checkingSession || canReset ? null : checkFailed ? CHECK_FAILED : NO_SESSION} />

          {/* Reset Password Form */}
          <FormError failure={error} />
          <form onSubmit={handleSubmit} className="resetForm">
            <PasswordField
              label="New Password"
              autoComplete="new-password"
              shown={shown}
              onShownChange={setShown}
              name="password"
              value={formData.password}
              onChange={handleChange}
              required
              disabled={isLoading || !canReset || checkingSession}
            />
            <PasswordField
              label="Confirm Password"
              autoComplete="new-password"
              shown={shown}
              onShownChange={setShown}
              name="confirmPassword"
              value={formData.confirmPassword}
              onChange={handleChange}
              required
              disabled={isLoading || !canReset || checkingSession}
            />

            <button 
              type="submit" 
              className="buttonRectangle"
              disabled={isLoading || !canReset || checkingSession}
            >
              {isLoading ? 'Resetting Password...' : 'Reset Password'}
            </button>
          </form>

          {/* Return to Login Section */}
          <div className="loginSection">
            <button type="button" className="loginLink" onClick={handleLogin}>
              Return to Login
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default ResetPassword; 