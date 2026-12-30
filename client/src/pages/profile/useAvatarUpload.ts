import { useState } from 'react';
import { updateAvatar } from '@/api/auth';
import { useAuth } from '@/auth/useAuth';
import { useSubmit } from '@/hooks/useSubmit';
import { AvatarImageError, prepareAvatar } from '@/lib/avatarImage';

/** Prepares a chosen file and uploads it, one at a time. */
export function useAvatarUpload({
  onStart,
  onUploaded,
}: {
  onStart: () => void;
  onUploaded: () => void;
}) {
  const { setCurrent } = useAuth();
  const { pending, error, run } = useSubmit();
  const [imageError, setImageError] = useState<string | null>(null);

  function upload(file: File) {
    void run(async () => {
      setImageError(null);
      onStart();
      let image: string;
      try {
        image = await prepareAvatar(file);
      } catch (reason) {
        // useSubmit would replace this message with a general one.
        if (!(reason instanceof AvatarImageError)) throw reason;
        setImageError(reason.message);
        return;
      }
      setCurrent(await updateAvatar({ image }));
      onUploaded();
    });
  }

  return { pending, error: imageError ?? error, upload };
}
