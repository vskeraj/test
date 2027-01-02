import type { GetServerSideProps } from "next";

// The admin area is split into Inventory and Orders; send /admin to Inventory.
export const getServerSideProps: GetServerSideProps = async () => ({
  redirect: { destination: "/admin/inventory", permanent: false },
});

export default function AdminIndex() {
  return null;
}
