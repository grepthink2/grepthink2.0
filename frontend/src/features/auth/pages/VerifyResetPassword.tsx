/**
 * The "check your email" screen after ForgotPassword; the reset link in that email lands on
 * /auth/confirm (ForgotPassword's `redirectTo`, and the checked-in "Reset password" template),
 * which opens the reset form.
 */
import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import GradientBackgroundWrapper from '@features/auth/components/GradientBackGroundWrapper';
// The page's card: without it a reload, which does not pass through ForgotPassword, draws none.
import './ForgotPassword.scss';
import '@features/auth/components/VerifyEmail.scss';

const VerifyResetPassword: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  
  const email = location.state?.email || '';

  // Redirect to forgot password if no email is provided
  React.useEffect(() => {
    if (!email) {
      navigate('/forgot-password');
    }
  }, [email, navigate]);

  const handleBack = () => {
    navigate('/forgot-password');
  };

  if (!email) {
    return null; // Will redirect in useEffect
  }

  return (
    <>
      <GradientBackgroundWrapper />
      <div className="pageWrapper">
        <div className="container">
          <div className="verifyEmailContainer">
            <h1 className="header">Check your email</h1>
            <p className="subtext">
              We sent a password reset link to {email}. Open the link to continue.
            </p>
            <div className="verifyForm">
              <button
                type="button"
                className="authButton"
                onClick={() => navigate('/login')}
              >
                Back to Login
              </button>
              <div className="signupSection">
                <span className="signupText">Wrong email?</span>
                <button type="button" className="signupLink" onClick={handleBack}>
                  Back to Forgot Password
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default VerifyResetPassword;
