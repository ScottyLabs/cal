import Link from "next/link";

export default function NotFound() {
  return (
    <div className="p-6">
      <h2 className="text-lg font-semibold dark:text-white">Page not found</h2>
      <Link href="/" className="text-sm text-gray-500 hover:underline dark:text-gray-400">
        Back to your calendar
      </Link>
    </div>
  );
}
