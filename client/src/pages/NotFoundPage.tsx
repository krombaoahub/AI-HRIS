import { Link } from 'react-router-dom';
import { PageHeading } from '@/components/PageHeading';

export function NotFoundPage() {
  return (
    <>
      <PageHeading title="Page not found" />
      <p>
        <Link to="/" className="underline underline-offset-4">
          Go to the dashboard
        </Link>
      </p>
    </>
  );
}
