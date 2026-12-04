
import { useState, useEffect, useCallback, useMemo } from "react";
import { useLocation } from "react-router-dom";
import api from "../../../utils/api";

export function useForms() {
  const { pathname } = useLocation();

  const [forms, setForms] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);

  const limit = 10;

  const fetchForms = useCallback(async () => {
    setIsLoading(true);

    try {
      const response = await api.get("/form", {
        params: { page: 1, limit: 1000 },
      });

      const data = response.data;

      const formsData = await Promise.all(
        (data.forms || []).map(async (form) => {
          console.log("FORM DATA FROM BACKEND:", form);
          let title = form.title;

          if (form.activityID) {
            try {
              const activityRes = await api.get(
                `/activities/${form.activityID}`
              );

              const activity = activityRes.data.activity;

              if (activity?.title) {
                title = activity.title;
              }
            } catch {
              // Fallback to form.title
            }
          }

          let responses = 0;

          try {
            const subRes = await api.get(
              `/submissions/form/${form._id}`
            );

            responses = subRes.data.total ?? 0;
          } catch {
            // Fallback to 0
          }

          // Keep the original sections.
          const sections = Array.isArray(form.sections)
            ? form.sections
            : [];

          // Collect fields from all sections.
          // Support old forms that use form.fields directly.
          const fields = sections.length
            ? sections.flatMap((section) =>
                Array.isArray(section.fields)
                  ? section.fields
                  : []
              )
            : Array.isArray(form.fields)
              ? form.fields
              : [];

          return {
            id: form._id,
            activityID: form.activityID,

            title: form.activityID
              ? "'" + title + "' Event Form"
              : title,

            responses,

            // Keep both sections and flattened fields.
            sections,
            fields,

            startDate: form.startDate,
            endDate: form.endDate,
            maxSubmissions: form.maxSubmissions,
            description: form.description,
            type: form.type,

            requiresLogin: Boolean(form.requiresLogin),
            sendEmailOnSubmission: Boolean(
              form.sendEmailOnSubmission
            ),

            submissionEmailSubject:
              form.submissionEmailSubject || "",

            submissionEmailBody:
              form.submissionEmailBody || "",

            createdAtRaw: form.createdAt,
            updatedAt: form.updatedAt,

            createdAt: form.createdAt
              ? new Date(form.createdAt).toLocaleDateString(
                  "en-US",
                  {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  }
                )
              : "",

            isOpen: form.status === "Active",
          };
        })
      );

      setForms(formsData);

      // Auto-close forms whose endDate has passed.
      const expired = formsData.filter(
        (form) =>
          form.isOpen &&
          form.endDate &&
          new Date(form.endDate) < new Date()
      );

      if (expired.length > 0) {
        await Promise.allSettled(
          expired.map((form) =>
            api.put(`/form/${form.id}/toggle`).catch(() => {})
          )
        );

        setForms((prev) =>
          prev.map((form) =>
            expired.some((item) => item.id === form.id)
              ? { ...form, isOpen: false }
              : form
          )
        );
      }
    } catch (error) {
      console.error("Failed to fetch forms:", error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchForms();
  }, [pathname, fetchForms]);

  const openCount = forms.filter((form) => form.isOpen).length;
  const closedCount = forms.filter((form) => !form.isOpen).length;
  const eventCount = forms.filter(
    (form) => !!form.activityID
  ).length;

  const filteredForms = useMemo(() => {
    if (filter === "open") {
      return forms.filter((form) => form.isOpen);
    }

    if (filter === "closed") {
      return forms.filter((form) => !form.isOpen);
    }

    if (filter === "events") {
      return forms.filter((form) => !!form.activityID);
    }

    return forms;
  }, [forms, filter]);

  const totalCount = filteredForms.length;
  const totalPages = Math.ceil(totalCount / limit) || 1;
  const safePage = Math.min(page, totalPages);

  const paginatedForms = useMemo(
    () =>
      filteredForms.slice(
        (safePage - 1) * limit,
        safePage * limit
      ),
    [filteredForms, safePage]
  );

  return {
    forms,
    setForms,
    filteredForms,
    paginatedForms,

    filter,

    setFilter: (value) => {
      setFilter(value);
      setPage(1);
    },

    isLoading,
    openCount,
    closedCount,
    eventCount,
    totalCount,

    page: safePage,
    setPage,

    totalPages,

    pagination: {
      totalItems: totalCount,
      totalPages,
      currentPage: safePage,
      itemsPerPage: limit,
    },

    refetch: fetchForms,
  };
}
