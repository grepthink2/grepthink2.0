/** The school-email code check: the six digits go to the server through the profiles client. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('@/lib/api/client', async () => ({
  ...(await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client')),
  apiRequest: client.apiRequest,
}));

import EduVerifyModal from '../EduVerifyModal';

function paste(code: string) {
  const [first] = screen.getAllByRole('textbox');
  fireEvent.paste(first, { clipboardData: { getData: () => code } });
}

describe('EduVerifyModal', () => {
  beforeEach(() => {
    client.apiRequest.mockReset();
  });

  it('posts the address and the code to verify-edu-email', async () => {
    client.apiRequest.mockResolvedValue({ id: 'u1', edu_email: 'ann@ucsc.edu' });
    render(<EduVerifyModal isOpen eduEmail="ann@ucsc.edu" onVerified={() => {}} onClose={() => {}} />);

    paste('123456');

    await waitFor(() => expect(client.apiRequest).toHaveBeenCalledTimes(1));
    const [endpoint, init] = client.apiRequest.mock.calls[0];
    expect(endpoint).toBe('/api/profiles/verify-edu-email');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ edu_email: 'ann@ucsc.edu', code: '123456' });
    expect(await screen.findByText('Email verified!')).toBeInTheDocument();
  });

  it("shows the server's reason when the code is refused", async () => {
    client.apiRequest.mockRejectedValue(new Error('Invalid verification code. 4 attempts left.'));
    render(<EduVerifyModal isOpen eduEmail="ann@ucsc.edu" onVerified={() => {}} onClose={() => {}} />);

    paste('000000');

    expect(await screen.findByText('Invalid verification code. 4 attempts left.')).toBeInTheDocument();
  });
});
