// Sample inputs carried over from the web app, used to prefill the generator, viewer, compare and converter screens.

/* eslint-disable */

export const REPORT_SAMPLE_TMDL = `table FactOrders
\tdescription: "Completed customer orders and revenue fact table."
\tcolumn OrderDate
\t\tdataType: dateTime
\tcolumn Region
\t\tdataType: string
\tmeasure TotalRevenue = SUM(FactOrders[OrderAmount])
\t\tdescription: "Total revenue across orders."
\tmeasure OrderCount = COUNT(FactOrders[OrderId])
\t\tdescription: "Total count of orders."`;

export const REPORT_DEFAULT_PROMPT =
  "Create an executive dashboard tracking TotalRevenue and OrderCount over OrderDate and by Region.";

export const COMPARE_SAMPLE_ORIGINAL = `table FactOrders
\tcolumn OrderAmount
\t\tdataType: double
\tmeasure OrderSum = SUM(FactOrders[OrderAmount])
\t\tformatString: #,0.00`;

export const COMPARE_SAMPLE_ENRICHED = `table FactOrders
\tdescription: "Fact table containing completed customer sales transactions and net revenue."
\tannotation GovernanceTier = "Certified"
\tcolumn OrderAmount
\t\tdataType: double
\t\tdescription: "Gross transaction amount in reporting currency before discounts."
\tmeasure OrderSum = SUM(FactOrders[OrderAmount])
\t\tdescription: "Total recognized Net Revenue across active orders."
\t\tformatString: #,0.00
\t\tannotation GlossaryTerm = "Net Revenue"`;

export const COMPARE_SAMPLE_GLOSSARY = `Net Revenue | Total revenue after returns, allowances, and discounts. | Net Sales, Total Revenue
Customer Churn | Percentage of customers lost over a given period. | Churn Rate`;

export const TMDL_SAMPLE = `table Product
\tlineageTag: 1ed64474-25aa-466b-9ede-68352ee31535

\tcolumn Product_cod
\t\tdataType: string
\t\tlineageTag: d6373dc1-e8e2-4586-b235-316816de138c
\t\tsummarizeBy: none
\t\tsourceColumn: Product_cod

\tcolumn Prodcut_ytd_cod
\t\tdataType: string
\t\tlineageTag: 2ea6e2a0-2311-4706-bc2f-6499a46ba740
\t\tsummarizeBy: none
\t\tsourceColumn: Prodcut_ytd_cod`;

export const VIEWER_SAMPLE_LAYOUT_JSON = JSON.stringify(
  {
    generatedAt: "2026-12-10T22:40:58.145Z",
    artifactType: "report",
    reportName: "PRODUCT Report",
    organizationId: "01a22d81-58b8-73e8-a8dd-3c8512efd4e4",
    semanticModelId: null,
    aiUsed: false,
    summary:
      "Generated report layout 'PRODUCT Report' with 1 page(s) and 4 visual container(s) from 1 TMDL table(s).",
    extractedMetadata: {
      tables: ["PRODUCT"],
      measures: [
        {
          name: "__superprova Hi ticket",
          table: "PRODUCT",
          expression:
            "CALCULATE(SUMX(SCONTRINI, SCONTRINI[INCASSATO_VAL]))\nisHidden\nchangedProperty = IsHidden",
          description: null,
        },
      ],
      columns: [
        {
          name: "ANNO_COD",
          table: "PRODUCT",
          dataType: "string",
          description: null,
        },
        {
          name: "MESE_COD",
          table: "PRODUCT",
          dataType: "string",
          description: null,
        },
        {
          name: "YEAR_CUST_TYPE_DES",
          table: "PRODUCT",
          dataType: "string",
          description: null,
        },
        {
          name: "CLI_DWH_KEY",
          table: "PRODUCT",
          dataType: "double",
          description: null,
        },
        {
          name: "TIER_YTD_COD",
          table: "PRODUCT",
          dataType: "string",
          description: null,
        },
        {
          name: "Tier Label ",
          table: "PRODUCT",
          dataType: "string",
          description: null,
        },
      ],
    },
    pagesMetadata: {
      $schema:
        "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/pagesMetadata/1.1.0/schema.json",
      pageOrder: ["ReportSection1"],
      activePageName: "ReportSection1",
      defaultDisplayOption: "FitToPage",
    },
    pages: [
      {
        $schema:
          "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/page/2.1.0/schema.json",
        name: "ReportSection1",
        displayName: "Overview",
        width: 1280,
        height: 720,
        displayOption: "FitToPage",
        visualContainers: [
          {
            $schema:
              "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.11.0/schema.json",
            name: "visual_kpi_1",
            position: {
              x: 40,
              y: 32,
              z: 0,
              width: 1144,
              height: 150,
              tabOrder: 1,
            },
            visual: {
              visualType: "card",
              title: "__superprova Hi ticket",
              queryBindings: {
                measures: [
                  {
                    table: "PRODUCT",
                    field: "__superprova Hi ticket",
                    role: "value",
                  },
                ],
                categories: [],
              },
            },
            howCreated: "AI-TMDL-Layout-Generator",
          },
          {
            $schema:
              "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.11.0/schema.json",
            name: "visual_main_chart",
            position: {
              x: 40,
              y: 204,
              z: 1,
              width: 680,
              height: 270,
              tabOrder: 2,
            },
            visual: {
              visualType: "clusteredColumnChart",
              title: "__superprova Hi ticket by YEAR_CUST_TYPE_DES",
              queryBindings: {
                measures: [
                  {
                    table: "PRODUCT",
                    field: "__superprova Hi ticket",
                    role: "value",
                  },
                ],
                categories: [
                  {
                    table: "PRODUCT",
                    field: "YEAR_CUST_TYPE_DES",
                    role: "axis",
                  },
                ],
              },
            },
            howCreated: "AI-TMDL-Layout-Generator",
          },
          {
            $schema:
              "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.11.0/schema.json",
            name: "visual_breakdown_chart",
            position: {
              x: 736,
              y: 204,
              z: 2,
              width: 504,
              height: 270,
              tabOrder: 3,
            },
            visual: {
              visualType: "clusteredBarChart",
              title: "__superprova Hi ticket by TIER_YTD_COD",
              queryBindings: {
                measures: [
                  {
                    table: "PRODUCT",
                    field: "__superprova Hi ticket",
                    role: "value",
                  },
                ],
                categories: [
                  {
                    table: "PRODUCT",
                    field: "TIER_YTD_COD",
                    role: "axis",
                  },
                ],
              },
            },
            howCreated: "AI-TMDL-Layout-Generator",
          },
          {
            $schema:
              "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.11.0/schema.json",
            name: "visual_detail_table",
            position: {
              x: 40,
              y: 492,
              z: 3,
              width: 1200,
              height: 200,
              tabOrder: 4,
            },
            visual: {
              visualType: "tableEx",
              title: "PRODUCT Breakdown",
              queryBindings: {
                measures: [
                  {
                    table: "PRODUCT",
                    field: "__superprova Hi ticket",
                    role: "column",
                  },
                ],
                categories: [
                  {
                    table: "PRODUCT",
                    field: "YEAR_CUST_TYPE_DES",
                    role: "row",
                  },
                  {
                    table: "PRODUCT",
                    field: "TIER_YTD_COD",
                    role: "row",
                  },
                  {
                    table: "PRODUCT",
                    field: "Tier Label ",
                    role: "row",
                  },
                ],
              },
            },
            howCreated: "AI-TMDL-Layout-Generator",
          },
        ],
      },
    ],
    bookmarks: [
      {
        $schema:
          "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/bookmark/2.1.0/schema.json",
        name: "Bookmark_473ce74f",
        displayName: "Report Default View",
        explorationState: {
          activeSection: "ReportSection1",
          sections: {
            ReportSection1: {
              visualContainers: {
                visual_kpi_1: {
                  singleVisual: { display: { mode: "visible" } },
                },
                visual_main_chart: {
                  singleVisual: { display: { mode: "visible" } },
                },
                visual_breakdown_chart: {
                  singleVisual: { display: { mode: "visible" } },
                },
                visual_detail_table: {
                  singleVisual: { display: { mode: "visible" } },
                },
              },
            },
          },
        },
      },
    ],
  },
  null,
  2,
);

export const PBIR_SAMPLE_INLINE_PAYLOAD = {
  definitionPbir: {
    version: "4.0",
    datasetReference: {
      byPath: {
        path: "../CommercialModel.SemanticModel",
      },
    },
  },
  reportJson: {
    width: 1280,
    height: 720,
    themeCollection: {
      customTheme: { name: "ExecutiveClean" },
    },
  },
  pagesMetadata: {
    activePageName: "OverviewPage",
    pageOrder: ["OverviewPage", "RegionalPage"],
  },
  pages: {
    OverviewPage: {
      pageJson: {
        name: "OverviewPage",
        displayName: "Executive Overview",
        ordinal: 0,
        width: 1280,
        height: 720,
      },
      visuals: {
        kpi_revenue: {
          name: "kpi_revenue",
          visualName: "Net Revenue KPI",
          position: { x: 24, y: 24, z: 0, width: 320, height: 150 },
          visual: {
            visualType: "card",
            query: {
              Values: [
                {
                  Measure: {
                    Expression: { SourceRef: { Entity: "Sales" } },
                    Property: "Net Revenue",
                  },
                },
              ],
            },
          },
        },
        chart_by_region: {
          name: "chart_by_region",
          visualName: "Revenue by Region",
          position: { x: 368, y: 24, z: 1, width: 880, height: 420 },
          visual: {
            visualType: "clusteredBarChart",
            query: {
              Category: {
                Column: {
                  Expression: { SourceRef: { Entity: "Geography" } },
                  Property: "Region",
                },
              },
              Values: [
                {
                  Measure: {
                    Expression: { SourceRef: { Entity: "Sales" } },
                    Property: "Net Revenue",
                  },
                },
              ],
            },
          },
        },
      },
    },
    RegionalPage: {
      pageJson: {
        name: "RegionalPage",
        displayName: "Regional Deep Dive",
        ordinal: 1,
        width: 1280,
        height: 720,
      },
      visuals: {},
    },
  },
  tmdlFiles: [
    {
      fileName: "tables/Sales.tmdl",
      content: [
        "table Sales",
        "\tcolumn NetRevenueValue",
        "\t\tdataType: double",
        "\t\tsourceColumn: net_revenue_value",
        "\tcolumn GeographyKey",
        "\t\tdataType: int64",
        "\t\tsourceColumn: geography_key",
        "\tmeasure 'Net Revenue' = SUM(Sales[NetRevenueValue])",
        "\t\tformatString: $#,0.00",
        "\tmeasure 'Gross Margin %' = DIVIDE(SUM(Sales[NetRevenueValue]) - 500, SUM(Sales[NetRevenueValue]))",
        "\t\tformatString: 0.0%",
      ].join("\n"),
    },
    {
      fileName: "tables/Geography.tmdl",
      content: [
        "table Geography",
        "\tcolumn GeographyKey",
        "\t\tdataType: int64",
        "\t\tsourceColumn: geography_key",
        "\tcolumn Region",
        "\t\tdataType: string",
        "\t\tsourceColumn: region",
      ].join("\n"),
    },
  ],
};
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
