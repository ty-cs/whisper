import { Notice } from '@/components/notice';

export default function NotFound() {
  return (
    <Notice
      title="There’s nothing here"
      icon="search"
      status="Not found"
      lead="This address doesn’t match any page.">
      If someone sent you this link, ask them to send the whole link again.
    </Notice>
  );
}
