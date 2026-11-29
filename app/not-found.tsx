import Image from 'next/image';
import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <Image src="/Claudable_Icon.png" alt="" width={40} height={40} className="mb-5 h-10 w-10 rounded-lg" />
      <h1 className="text-base font-semibold text-gray-900">Page not found</h1>
      <p className="mt-1 text-sm text-gray-500">This page or project does not exist.</p>
      <Link
        href="/"
        className="mt-5 rounded-lg bg-gray-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-gray-700"
      >
        Back to home
      </Link>
    </div>
  );
}
