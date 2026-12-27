import { defineRouteConfig } from "@medusajs/admin-sdk";
import { ChatBubble } from "@medusajs/icons";
import {
  Container,
  createDataTableColumnHelper,
  createDataTableFilterHelper,
  DataTable,
  type DataTableDateComparisonOperator,
  type DataTableFilteringState,
  type DataTablePaginationState,
  Heading,
  Text,
  useDataTable,
} from "@medusajs/ui";
import { useState } from "react";
import { Link } from "react-router-dom";
import { LowCreditsAlert } from "../../components/low-credits-alert";
import { SendSmsButton, SmsAction } from "../../components/send-sms";
import { SenderAlert } from "../../components/sender-alert";
import { formatDate, SmsStatus, SmsText } from "../../components/sms-cells";
import { type Sms, useBalance, useSms } from "../../lib/api";
import { formatCredits } from "../../lib/format-credits";
import { STATUS_FILTERS } from "../../lib/statuses";

const columnHelper = createDataTableColumnHelper<Sms>();
const columns = [
  columnHelper.accessor("created_at", {
    header: "Date",
    cell: ({ getValue }) => <span className="whitespace-nowrap">{formatDate(getValue())}</span>,
  }),
  columnHelper.accessor("to", {
    header: "To",
    cell: ({ getValue }) => <span className="whitespace-nowrap">{getValue()}</span>,
  }),
  columnHelper.accessor("status", {
    header: "Status",
    cell: ({ row }) => <SmsStatus sms={row.original} />,
  }),
  columnHelper.accessor("text", {
    header: "Text",
    cell: ({ row }) => (
      <div className="min-w-[240px] max-w-[480px] py-2">
        <SmsText sms={row.original} />
      </div>
    ),
  }),
  columnHelper.accessor("order_id", {
    header: "Order",
    cell: ({ row: { original } }) =>
      original.order_id && original.order_display_id !== null ? (
        <Link
          to={`/orders/${original.order_id}`}
          className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
        >
          #{original.order_display_id}
        </Link>
      ) : (
        "–"
      ),
  }),
  columnHelper.accessor("id", {
    // Medusa makes a column named "action" as narrow as an icon.
    id: "send-or-cancel",
    header: "",
    // Its tooltip would also open for the form, and take the Escape key from it.
    truncateTooltip: false,
    cell: ({ row }) => <SmsAction sms={row.original} />,
  }),
];

const filterHelper = createDataTableFilterHelper<Sms>();
const DAY_MS = 24 * 60 * 60_000;

/** The start of today and of some days before it, in the time zone of the admin's browser. */
function startOfDay(daysAgo: number): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return new Date(today.getTime() - daysAgo * DAY_MS).toISOString();
}

function filters() {
  return [
    filterHelper.accessor("status", {
      type: "multiselect",
      label: "Status",
      options: STATUS_FILTERS,
    }),
    filterHelper.accessor("created_at", {
      type: "date",
      label: "Date",
      options: [
        { label: "Today", value: { $gte: startOfDay(0) } },
        { label: "Last 7 days", value: { $gte: startOfDay(7) } },
        { label: "Last 30 days", value: { $gte: startOfDay(30) } },
      ],
    }),
  ];
}

const PAGE_SIZE = 20;

const SmsPage = () => {
  const [search, setSearch] = useState("");
  const [filtering, setFiltering] = useState<DataTableFilteringState>({});
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });
  const [tableFilters] = useState(filters);

  const statuses = filtering.status as string[] | undefined;
  const dates = filtering.created_at as DataTableDateComparisonOperator | undefined;
  const { data, isLoading, isError } = useSms({
    limit: pagination.pageSize,
    offset: pagination.pageIndex * pagination.pageSize,
    // Only digits can match a number, and the store refuses a search without any.
    q: /\d/.test(search) ? search : undefined,
    status: statuses?.length ? statuses.join(",") : undefined,
    date_from: dates?.$gte,
    date_to: dates?.$lte,
  });

  const table = useDataTable({
    data: data?.messages ?? [],
    columns,
    filters: tableFilters,
    getRowId: (sms) => sms.id,
    rowCount: data?.count ?? 0,
    isLoading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    pagination: { state: pagination, onPaginationChange: setPagination },
  });

  return (
    <div className="flex flex-col gap-y-3">
      <LowCreditsAlert />
      <SenderAlert />
      <Container className="p-0">
        <DataTable instance={table}>
          <DataTable.Toolbar className="flex flex-col items-start justify-between gap-2 md:flex-row md:items-center">
            <div>
              <Heading>SMS</Heading>
              <Balance />
            </div>
            <div className="flex items-center gap-2">
              <DataTable.FilterMenu tooltip="Filter" />
              <DataTable.Search placeholder="Search by mobile number" />
              <SendSmsButton />
            </div>
          </DataTable.Toolbar>
          {isError && <Notice>The SMS could not be loaded. Reload the page to try again.</Notice>}
          {data?.texts_available === false && (
            <Notice>Rayo SMS does not answer now, so some texts are missing.</Notice>
          )}
          <DataTable.Table
            emptyState={{
              empty: {
                heading: "No SMS yet",
                description: "The SMS that your store sends appear here.",
              },
              filtered: { heading: "No results", description: "No SMS matches your search." },
            }}
          />
          <DataTable.Pagination />
        </DataTable>
      </Container>
    </div>
  );
};

export default SmsPage;

function Balance() {
  const { data, isLoading } = useBalance();
  if (isLoading) return null;
  const known = data !== undefined && data.credits !== null;
  return (
    <Text size="small" className="text-ui-fg-subtle">
      {known ? `Balance: ${formatCredits(data.credits!)}` : "The balance is not available now."}
    </Text>
  );
}

function Notice({ children }: { children: string }) {
  return (
    <Text size="small" className="text-ui-fg-subtle border-ui-border-base border-t px-6 py-3">
      {children}
    </Text>
  );
}

export const config = defineRouteConfig({
  label: "SMS",
  icon: ChatBubble,
  // Only matters in a store with roles. The routes check the same permission.
  permissions: ["notification:read"],
});
