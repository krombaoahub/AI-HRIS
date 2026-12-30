import { AVATAR_SOURCE_TYPES, type CurrentUser } from '@app/shared';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Avatar } from '@/components/Avatar';
import { Section } from '@/components/Section';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { Notice } from '@/hooks/useNotice';
import { cn } from '@/lib/utils';
import { RemovePictureDialog } from './RemovePictureDialog';
import { useAvatarUpload } from './useAvatarUpload';

export function ProfilePictureSection({
  user,
  notice,
}: {
  user: CurrentUser['user'];
  notice: Notice;
}) {
  const { pending, error, upload } = useAvatarUpload({
    onStart: () => notice.showSuccess(''),
    onUploaded: () => notice.showSuccess('Profile picture updated.'),
  });
  const [removing, setRemoving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const chooseButton = useRef<HTMLButtonElement>(null);
  const wasPending = useRef(false);
  const hasPicture = user.avatarVersion !== null;

  // Browsers may drop the focus of a button that is disabled while uploading.
  useEffect(() => {
    if (wasPending.current && !pending && document.activeElement === document.body) {
      chooseButton.current?.focus();
    }
    wasPending.current = pending;
  }, [pending]);

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // So that the same file can be chosen again.
    event.target.value = '';
    if (file) upload(file);
  }

  return (
    <Section title="Profile picture">
      <div className="space-y-3">
        <Avatar person={user} size="lg" />
        <div className="flex flex-wrap gap-2">
          <Button ref={chooseButton} disabled={pending} onClick={() => input.current?.click()}>
            {hasPicture ? 'Change picture' : 'Upload picture'}
          </Button>
          {hasPicture && (
            <Button variant="outline" disabled={pending} onClick={() => setRemoving(true)}>
              Remove picture
            </Button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept={AVATAR_SOURCE_TYPES.join(',')}
          aria-label="Profile picture file"
          className="hidden"
          onChange={choose}
        />
        <p className="text-sm text-muted-foreground">
          JPEG, PNG or WebP, up to 10 MB. The picture is cropped to a square and visible to all
          colleagues.
        </p>
        <p role="status" className={cn('text-sm font-medium', !pending && 'sr-only')}>
          {pending ? 'Uploading picture...' : ''}
        </p>
        {error && <Alert variant="destructive">{error}</Alert>}
      </div>
      {removing && (
        <RemovePictureDialog
          onClose={() => setRemoving(false)}
          onRemoved={() => {
            setRemoving(false);
            notice.showSuccess('Profile picture removed.');
          }}
          onNotFound={(message) => {
            setRemoving(false);
            notice.showError(message);
          }}
        />
      )}
    </Section>
  );
}
