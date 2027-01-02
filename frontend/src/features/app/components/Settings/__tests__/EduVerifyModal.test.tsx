/** The school-email code check: the six digits go to the server through the profiles client. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onTouchScreen } from '@/test/touch';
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

  it('sends the code when the last empty box is not the sixth', async () => {
    client.apiRequest.mockResolvedValue({ id: 'u1', edu_email: 'ann@ucsc.edu' });
    const user = userEvent.setup();
    render(<EduVerifyModal isOpen eduEmail="ann@ucsc.edu" onVerified={() => {}} onClose={() => {}} />);
    const boxes = screen.getAllByRole('textbox');
    await waitFor(() => expect(boxes[0]).toHaveFocus());

    await user.keyboard('1');
    await user.click(boxes[2]);
    await user.keyboard('3456');
    expect(client.apiRequest).not.toHaveBeenCalled();
    await user.type(boxes[1], '2');

    await waitFor(() => expect(client.apiRequest).toHaveBeenCalledTimes(1));
    expect(JSON.parse(client.apiRequest.mock.calls[0][1].body)).toEqual({
      edu_email: 'ann@ucsc.edu',
      code: '123456',
    });
  });

  it('opens ready to type on a touch screen too: the code is all there is to do', async () => {
    onTouchScreen();
    render(<EduVerifyModal isOpen eduEmail="ann@ucsc.edu" onVerified={() => {}} onClose={() => {}} />);
    await waitFor(() => expect(screen.getAllByRole('textbox')[0]).toHaveFocus());
  });

  it('takes the next code from the first box after a refused one', async () => {
    client.apiRequest.mockRejectedValue(new Error('Invalid verification code. 4 attempts left.'));
    const user = userEvent.setup();
    render(<EduVerifyModal isOpen eduEmail="ann@ucsc.edu" onVerified={() => {}} onClose={() => {}} />);
    const boxes = screen.getAllByRole('textbox');
    await waitFor(() => expect(boxes[0]).toHaveFocus());

    await user.keyboard('000000');
    await screen.findByText('Invalid verification code. 4 attempts left.');
    await user.keyboard('78');

    expect(boxes.map((box) => (box as HTMLInputElement).value)).toEqual(['7', '8', '', '', '', '']);
  });
});
