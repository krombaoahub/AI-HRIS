import { removeAvatar } from '@/api/auth';
import { useAuth } from '@/auth/useAuth';
import { ConfirmDialog } from '@/components/ConfirmDialog';

export function RemovePictureDialog({
  onRemoved,
  onNotFound,
  onClose,
}: {
  onRemoved: () => void;
  onNotFound: (message: string) => void;
  onClose: () => void;
}) {
  const { setCurrent } = useAuth();
  return (
    <ConfirmDialog
      title="Remove profile picture?"
      description="Your initials will be shown instead."
      confirmLabel="Remove"
      cancelLabel="Keep picture"
      onClose={onClose}
      onNotFound={onNotFound}
      onConfirm={async () => {
        setCurrent(await removeAvatar());
        onRemoved();
      }}
    />
  );
}
