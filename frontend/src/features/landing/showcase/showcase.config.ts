import arsenalBioLogo from '@assets/showcase/logos/arsenal-bio.svg';
import brinqaLogo from '@assets/showcase/logos/brinqa.webp';
import dellTechnologiesLogo from '@assets/showcase/logos/dell-technologies.svg';
import keysightLogo from '@assets/showcase/logos/keysight.webp';
import nutanixLogo from '@assets/showcase/logos/nutanix.webp';
import oxfordInstrumentsLogo from '@assets/showcase/logos/oxford-instruments.webp';
import seeChangeNowLogo from '@assets/showcase/logos/see-change-now.webp';
import ucSantaCruzLogo from '@assets/showcase/logos/uc-santa-cruz.webp';
import attackOfTheLlmsPoster from '@assets/showcase/attack-of-the-llms-poster.webp';
import attackOfTheLlmsThumb from '@assets/showcase/attack-of-the-llms-thumb.webp';
import dawlabThumb from '@assets/showcase/dawlab-thumb.webp';
import dellLcbotPoster from '@assets/showcase/dell-lcbot-poster.webp';
import dellLcbotThumb from '@assets/showcase/dell-lcbot-thumb.webp';
import experimentVisualizationToolPoster from '@assets/showcase/experiment-visualization-tool-poster.webp';
import experimentVisualizationToolThumb from '@assets/showcase/experiment-visualization-tool-thumb.webp';
import hardwareValidationDashboardPoster from '@assets/showcase/hardware-validation-dashboard-poster.webp';
import hardwareValidationDashboardThumb from '@assets/showcase/hardware-validation-dashboard-thumb.webp';
import islandEarthOdysseyPoster from '@assets/showcase/island-earth-odyssey-poster.webp';
import islandEarthOdysseyThumb from '@assets/showcase/island-earth-odyssey-thumb.webp';
import keysightAiPluginGenerationPoster from '@assets/showcase/keysight-ai-plugin-generation-poster.webp';
import keysightAiPluginGenerationThumb from '@assets/showcase/keysight-ai-plugin-generation-thumb.webp';
import nutanixLogsearchChatbotPoster from '@assets/showcase/nutanix-logsearch-chatbot-poster.webp';
import nutanixLogsearchChatbotThumb from '@assets/showcase/nutanix-logsearch-chatbot-thumb.webp';
import ucscPdCrimeVisualizationPoster from '@assets/showcase/ucsc-pd-crime-visualization-poster.webp';
import ucscPdCrimeVisualizationThumb from '@assets/showcase/ucsc-pd-crime-visualization-thumb.webp';
import xRayArtifactDetectionPoster from '@assets/showcase/x-ray-artifact-detection-poster.webp';
import xRayArtifactDetectionThumb from '@assets/showcase/x-ray-artifact-detection-thumb.webp';

/**
 * The public showcase's content. To add a project, add a record here and its images under
 * assets/showcase/: <slug>-thumb.webp (800 x 500) and, with a poster, <slug>-poster.webp (1920 wide).
 * A sponsor's logo goes under assets/showcase/logos/: its own SVG where it has one, else a PNG or
 * JPG of at least 900 px wide converted to WebP, from the sponsor's site or its CSSPP page.
 * Two projects of one sponsor share its logo.
 * Its text comes from the source named above it and from its poster, and claims nothing they do not say.
 */

export type ProjectKind = 'sponsored' | 'student';

export interface Institution {
  id: string;
  name: string;
}

export interface ShowcaseImage {
  src: string;
  alt: string;
}

export interface ShowcaseProject {
  /** Unique and URL-safe: the project's address is /projects/<slug>. */
  slug: string;
  kind: ProjectKind;
  /** An Institution id. */
  institution: string;
  title: string;
  /** What the product does, in one sentence of at most TAGLINE_MAX characters. */
  tagline: string;
  /** Paragraphs. */
  summary: string[];
  /** Set on every sponsored project, and on no student one. */
  sponsor?: string;
  /** The sponsor's logo, on a light background; `sponsor` is its alt text. Set with `sponsor`. */
  sponsorLogo?: string;
  /** '2024-25' for a sponsored project, 'Fall 2025' for a student one. */
  term: string;
  course: 'CSE 115A' | 'CSE 115B/C';
  /** One line, only where the source states a result. */
  outcome?: string;
  /**
   * The landing page's one line about the project, of at most HIGHLIGHT_MAX characters: its result where
   * the source states one, otherwise what it was built to do. Sponsored records only.
   */
  highlight?: string;
  /** Students only, never the sponsor's staff. */
  team: string[];
  thumbnail: ShowcaseImage;
  poster?: ShowcaseImage & { pdfUrl?: string };
  links: { label: string; href: string }[];
}

export const TAGLINE_MAX = 110;
export const HIGHLIGHT_MAX = 64;

export const DEFAULT_INSTITUTION = 'ucsc';

export const INSTITUTIONS: Institution[] = [{ id: 'ucsc', name: 'UC Santa Cruz' }];

export const PROJECTS: ShowcaseProject[] = [
  // Source: https://csspp.engineering.ucsc.edu/capstone/attack-of-the-llms-project-brinqa-inc/
  {
    slug: 'attack-of-the-llms',
    kind: 'sponsored',
    institution: 'ucsc',
    title: 'Attack of the LLMs',
    tagline: 'Turns plain-language questions into Brinqa Query Language, so customers can skip the syntax.',
    summary: [
      "Brinqa's Unified Exposure Management platform lets companies manage cyber risk data and act on threats. The data sits in data models that can vary by company, and customers reach it through the proprietary Brinqa Query Language (BQL).",
      "The team's large language model converts natural language prompts to BQL queries, so Brinqa customers can manage their data without knowing BQL syntax.",
    ],
    sponsor: 'Brinqa',
    sponsorLogo: brinqaLogo,
    term: '2024-25',
    course: 'CSE 115B/C',
    outcome: 'From the team\'s poster: the final architecture "is now being adopted by Brinqa as part of their internal text-to-BQL system."',
    highlight: "Being adopted as part of Brinqa's internal text-to-BQL system",
    team: ['Advik Kunta', 'Anusha Pai', 'Anurag Umale', 'Nathan Nguyen', 'Sai Bhujangari', 'Tyler Pragides'],
    thumbnail: {
      src: attackOfTheLlmsThumb,
      alt: 'Diagram of the BQL generator: a user prompt passes through document retrieval and a fine-tuned model to become a BQL query',
    },
    poster: {
      src: attackOfTheLlmsPoster,
      alt: 'Project poster for Attack of the LLMs, with the user flow, the BQL generator and evaluator diagrams, and the results',
      pdfUrl: 'https://drive.google.com/file/d/11H_QQhKAn3z9tH2JPkKUpHrGg_fp9t_n/view',
    },
    links: [
      { label: 'CSSPP project page', href: 'https://csspp.engineering.ucsc.edu/capstone/attack-of-the-llms-project-brinqa-inc/' },
    ],
  },
  // Source: https://csspp.engineering.ucsc.edu/capstone/experiment-visualization-tool-arsenal-bio-inc/
  {
    slug: 'experiment-visualization-tool',
    kind: 'sponsored',
    institution: 'ucsc',
    title: 'Experiment Visualization Tool',
    tagline: 'An interactive tool for scientists to plan, visualize and manage biological experiments.',
    summary: [
      'The team built an interactive tool that supports scientists in planning, visualizing and managing biological experiments.',
      'It is designed to replace visualizing experiments by hand in Google Sheets or Lucidchart, which is time-consuming and error-prone.',
    ],
    sponsor: 'Arsenal Bio',
    sponsorLogo: arsenalBioLogo,
    term: '2024-25',
    course: 'CSE 115B/C',
    highlight: 'Designed to replace visualizing experiments by hand',
    team: [
      'Arnav Nepal', 'Diego Yanez', 'Eric Phuong', 'Jia Cheng Liu', 'Katherine Kosolapova',
      'Margaret Heathcote', 'Navaneeth Srinivasan', 'Simon Zhao', 'Sakshi Konnur', 'Violet Solorio Gaitan',
    ],
    thumbnail: {
      src: experimentVisualizationToolThumb,
      alt: "The tool's plate view: a grid of wells colored by group, beside panels for plate settings, one well's attributes and the audit log",
    },
    poster: {
      src: experimentVisualizationToolPoster,
      alt: 'Project poster for the Experiment Visualization Tool, with screenshots of its dashboard, experiment view and plate view, and its architecture',
      pdfUrl: 'https://drive.google.com/file/d/1FMx7JlH9zvbgh5HMX1SdNSIA9JZFKgyW/view',
    },
    links: [
      // The team's own repository: demo recordings, the slides and the poster. It says the code itself can't be shared.
      { label: 'Demos on GitHub', href: 'https://github.com/kkosolap/expviztool' },
      { label: 'CSSPP project page', href: 'https://csspp.engineering.ucsc.edu/capstone/experiment-visualization-tool-arsenal-bio-inc/' },
    ],
  },
  // Source: https://csspp.engineering.ucsc.edu/capstone/oxford-instruments-x-ray-technologies/
  {
    slug: 'x-ray-artifact-detection',
    kind: 'sponsored',
    institution: 'ucsc',
    title: 'X-Ray Artifact Detection Automation',
    tagline: 'Automates finding radio-opaque artifacts in beryllium disks for quality assurance operators.',
    summary: [
      "The team's Alpine Software is an automated production system that detects radio-opaque artifacts within a beryllium disk. It brings instrument control and image processing together in one skeuomorphic interface.",
      "Quality assurance operators get a streamlined way to flag potential artifacts, then replace or categorize samples that do not meet a customer's requirements.",
    ],
    sponsor: 'Oxford Instruments',
    sponsorLogo: oxfordInstrumentsLogo,
    term: '2023-24',
    course: 'CSE 115B/C',
    outcome: 'Acquisition time can be cut by up to 80%.',
    team: ['Akash Balakrishnan', 'Andrew Yegiayan', 'Alec Navapanich', 'Colby Frey', 'Alan Tan'],
    thumbnail: {
      src: xRayArtifactDetectionThumb,
      alt: "Diagram linking the Alpine Tower's power supply, pneumatics, camera and items under test to the software that controls them",
    },
    poster: {
      src: xRayArtifactDetectionPoster,
      alt: 'Project poster for X-Ray Artifact Detection Automation, with an X-ray showing an artifact, the Alpine Tower, a system diagram and the results',
      pdfUrl: 'https://csspp.engineering.ucsc.edu/files/2024/09/Oxford-Instruments-X-Ray-Technologies-Artifact-Detection-Automation.pdf',
    },
    links: [
      { label: 'Project presentation (video)', href: 'https://www.youtube.com/watch?v=hS8FbrlYCH4' },
      { label: 'CSSPP project page', href: 'https://csspp.engineering.ucsc.edu/capstone/oxford-instruments-x-ray-technologies/' },
    ],
  },
  // Source: https://csspp.engineering.ucsc.edu/capstone/dell-lcbot/
  {
    slug: 'dell-lcbot',
    kind: 'sponsored',
    institution: 'ucsc',
    title: 'Dell LCBot',
    tagline: 'A chatbot that helps system administrators troubleshoot failed upgrades and pre-check issues.',
    summary: [
      'When a system upgrade fails or a pre-check reports issues, system administrators may spend a few days sifting through documents by hand to find a solution.',
      'Dell LCBot aims to cut that downtime with a retrieval-augmented generation (RAG) chatbot, built on open-source large language models, that semi-automates troubleshooting. The team also used techniques such as markdown chunk splitting and prompt engineering to reduce downtime further.',
    ],
    sponsor: 'Dell Technologies',
    sponsorLogo: dellTechnologiesLogo,
    term: '2023-24',
    course: 'CSE 115B/C',
    outcome: 'From the team\'s poster: the chatbot answers questions about upgrade workflows and bug fixes, "reducing the time it takes to find the right documents from several days to seconds."',
    highlight: 'Finding the right documents, from several days to seconds',
    team: ['Avneesh Muralitharan', 'Brandon Llanes', 'Eunice Hong', 'Jodh Khubbar', 'Josue Martinez', 'Justin Lu'],
    thumbnail: {
      src: dellLcbotThumb,
      alt: "Diagram of the chatbot: the user's product, error type and question lead to a keyword search, retrieved documents and a generated answer",
    },
    poster: {
      src: dellLcbotPoster,
      alt: 'Project poster for Dell LCBot, with diagrams of how it answers a question, its workflow, and a chart of certification exam scores',
      pdfUrl: 'https://csspp.engineering.ucsc.edu/files/2024/09/Dell-LCBot.pdf',
    },
    links: [
      { label: 'Project presentation (video)', href: 'https://www.youtube.com/watch?v=oqC96ic6H28' },
      { label: 'CSSPP project page', href: 'https://csspp.engineering.ucsc.edu/capstone/dell-lcbot/' },
    ],
  },
  // Source: https://csspp.engineering.ucsc.edu/capstone/island-earth-odyssey/
  {
    slug: 'island-earth-odyssey',
    kind: 'sponsored',
    institution: 'ucsc',
    title: 'Island Earth Odyssey',
    tagline: 'Unity mini-games that show players the causes of the climate crisis and its solutions.',
    summary: [
      'The goal of this project was to create independent mini-games in Unity that encourage climate activism. The games show players the causes of the climate crisis and the solutions to it.',
    ],
    sponsor: 'See Change Now',
    sponsorLogo: seeChangeNowLogo,
    term: '2023-24',
    course: 'CSE 115B/C',
    outcome: 'The team made two games, Green City Manager and Turtle Recon, and posted Green City Manager on itch.io.',
    team: ['Granger Pasko', 'Victor Maher', 'Cindy Wong', 'Ben Styles', 'Hersh Rudrawal', 'Keith Zhou'],
    thumbnail: {
      src: islandEarthOdysseyThumb,
      alt: 'Screenshots of the two games: a city seen from above with a solar farm, and a sea turtle swimming over a reef',
    },
    poster: {
      src: islandEarthOdysseyPoster,
      alt: 'Project poster for Island Earth Odyssey, with screenshots and system diagrams of Green City Manager and Turtle Recon',
      pdfUrl: 'https://csspp.engineering.ucsc.edu/files/2024/09/Island-Earth-Odyssey.pdf',
    },
    links: [
      // Where the poster's short link, tinyurl.com/grnctymn, leads.
      { label: 'Play Green City Manager', href: 'https://apileofbacon.itch.io/green-city-manager' },
      { label: 'Project presentation (video)', href: 'https://www.youtube.com/watch?v=4_k42nyLCyE' },
      { label: 'CSSPP project page', href: 'https://csspp.engineering.ucsc.edu/capstone/island-earth-odyssey/' },
    ],
  },
  // Sources: https://csspp.engineering.ucsc.edu/capstone/ucsc-pd-crime-visualization/ and, for the later
  // teams and the launch, https://news.ucsc.edu/2025/05/uc-santa-cruz-police-students-collaborate-on-innovative-crime-visualization-dashboard/
  {
    slug: 'ucsc-pd-crime-visualization',
    kind: 'sponsored',
    institution: 'ucsc',
    title: 'UCSC PD Crime Visualization',
    tagline: 'A public dashboard of campus crime data, with charts, trends and maps, for the police and the community.',
    summary: [
      "The UC Santa Cruz Police Department's crime tracker was difficult to understand and underutilized by the public. The team set out to build a data analytic tool that helps the department formulate intervention strategies and is easily accessible to students and faculty.",
      "Records from the department's Records Information Management System (RIMS) reach the team's server only after they have been sanitized. They are classified into offense categories and stored in PostgreSQL. Power BI shows crime frequencies and trends, a Mapbox heat map and an ArcGIS pin map show where they happen, and filters change the date range, location and crime type.",
      'UC Santa Cruz News reports that the project began in winter quarter 2024 with the first five students listed here, continued through the fall with four more, and was finished by a third group of three by the end of spring 2025.',
    ],
    sponsor: 'UC Santa Cruz Police Department',
    sponsorLogo: ucSantaCruzLogo,
    term: '2023-24',
    course: 'CSE 115B/C',
    outcome: 'From UC Santa Cruz News, May 2025: the dashboard "underwent beta testing and is now live on the UC Santa Cruz Police Department website."',
    highlight: 'Now live on the UC Santa Cruz Police Department website',
    team: [
      'Nicolas Martinez', 'Nicholas Reis', 'Brandon Lau', 'Harsh Jha', 'Jose Patino',
      'Matthew Dang', 'Kevin Tran', 'Van Ly', 'Taylor Yee',
      'Soham Rajadhyaksha', 'Jiemas Rubio', 'Mignot Mesele',
    ],
    thumbnail: {
      src: ucscPdCrimeVisualizationThumb,
      alt: 'The cases dashboard: a pie chart of cases by crime nature, bar and line charts by location and date, and a heat map of campus',
    },
    poster: {
      src: ucscPdCrimeVisualizationPoster,
      alt: 'Project poster for UCSC PD Crime Visualization, with its data pipeline, the cases and incidents dashboards, a pin map and the key features',
      pdfUrl: 'https://csspp.engineering.ucsc.edu/files/2024/09/UCSC-PD-Crime-Visualization.pdf',
    },
    links: [
      { label: 'Live dashboard', href: 'https://police.ucsc.edu/crime-prevention/interactive-crime-log-and-map/' },
      { label: 'UC Santa Cruz News article', href: 'https://news.ucsc.edu/2025/05/uc-santa-cruz-police-students-collaborate-on-innovative-crime-visualization-dashboard/' },
      { label: 'Project presentation (video)', href: 'https://www.youtube.com/watch?v=h3dwvYMu2Lc' },
      { label: 'CSSPP project page', href: 'https://csspp.engineering.ucsc.edu/capstone/ucsc-pd-crime-visualization/' },
    ],
  },
  // Source: https://csspp.engineering.ucsc.edu/capstone/keysight-ai-plugin-generation-project/
  {
    slug: 'keysight-ai-plugin-generation',
    kind: 'sponsored',
    institution: 'ucsc',
    title: 'Keysight AI Plugin Generation Project',
    tagline: 'Generates and verifies OpenTAP plugins for a device with two LLMs, so test engineers can focus on testing.',
    summary: [
      "Test engineers, who do not necessarily have a software background, spend time learning how to create a new plugin for every device they want to test with OpenTAP, Keysight's open source test automation project.",
      "The team's tool takes a user's device specifications and creates a plugin in Python or C#. One LLM generates the code and a second verifies it, both drawing on a database of PDF documentation (a RAG approach) to reduce hallucinations. A plugin judged incorrect is generated once more, and is then returned either way, with a description of what is wrong if it still fails.",
    ],
    sponsor: 'Keysight Technologies',
    sponsorLogo: keysightLogo,
    term: '2023-24',
    course: 'CSE 115B/C',
    outcome: 'From the team\'s poster: comparing a developer coding a plugin from scratch with waiting for one to be generated, "we reduced the development time of OpenTap plugins by ~75%."',
    highlight: 'OpenTAP plugin development time reduced by about 75%',
    team: ['Madeline Miller', 'Ahmad Joseph', 'Philip Xie', 'Huy Nguyen', 'Shaunveer Gill'],
    thumbnail: {
      src: keysightAiPluginGenerationThumb,
      alt: "The tool's architecture: a form for the device's specifications, a server, and the generated plugin in OpenTAP controlling a power supply",
    },
    poster: {
      src: keysightAiPluginGenerationPoster,
      alt: 'Project poster for the Keysight AI Plugin Generation Project, with its terminology, the two-LLM approach, the architecture and the results',
      pdfUrl: 'https://csspp.engineering.ucsc.edu/files/2024/09/Keysight-AI-Plugin-Generation-Project.pdf',
    },
    links: [
      { label: "Keysight's OpenTAP blog post", href: 'https://blog.opentap.io/opentap-in-education-ucsc-students-automate-plugin-creation-using-ai' },
      { label: 'GitHub repository', href: 'https://github.com/aajoseph-dev/UCSC-Keysight' },
      { label: 'Demo video', href: 'https://www.youtube.com/watch?v=7ZHQsFYpoeQ' },
      { label: 'Project presentation (video)', href: 'https://www.youtube.com/watch?v=JtrP1V9KheQ' },
      { label: 'CSSPP project page', href: 'https://csspp.engineering.ucsc.edu/capstone/keysight-ai-plugin-generation-project/' },
    ],
  },
  // Source: https://csspp.engineering.ucsc.edu/capstone/hardware-validation-dashboard/
  {
    slug: 'hardware-validation-dashboard',
    kind: 'sponsored',
    institution: 'ucsc',
    title: 'Hardware Validation Dashboard',
    tagline: "A dashboard that shows the results of Nutanix's daily regression tests at a glance.",
    summary: [
      "Nutanix had to parse through hundreds of separate emails to identify trends in test failures. Each test generated about 2,000 lines of hardware configuration data in JSON, and the structure of that data wasn't consistent.",
      "The team wrote a recursive JSON parser, a loader generic enough to handle over two years' worth of semi-structured data, and a dashboard that shows a test's results over a timespan, with a link to all of the information in a cleaner format.",
    ],
    sponsor: 'Nutanix',
    sponsorLogo: nutanixLogo,
    term: '2023-24',
    course: 'CSE 115B/C',
    outcome: 'From the team\'s poster: "The dashboard has been deployed with Nutanix," and the loader has ingested the prior test result data.',
    highlight: 'Deployed with Nutanix to centralize test result data',
    team: ['Ankur Ahir', 'Jonathan Michel', 'Matthew Polis', 'Mathew Raju', 'Rehan Ali'],
    thumbnail: {
      src: hardwareValidationDashboardThumb,
      alt: "The main dashboard's table view: a group of hard drive tests, each row with its status, system, start time and runtime",
    },
    poster: {
      src: hardwareValidationDashboardPoster,
      alt: 'Project poster for the Hardware Validation Dashboard, with the JSON the team started from, the main dashboard, the architecture and the results',
      pdfUrl: 'https://csspp.engineering.ucsc.edu/files/2024/09/Hardware-Validation-Dashboard.pdf',
    },
    links: [
      { label: 'Project presentation (video)', href: 'https://www.youtube.com/watch?v=1vEvf84XTgw' },
      { label: 'CSSPP project page', href: 'https://csspp.engineering.ucsc.edu/capstone/hardware-validation-dashboard/' },
    ],
  },
  // Source: https://csspp.engineering.ucsc.edu/capstone/logsearch-chatbot-nutanix-inc/
  {
    slug: 'nutanix-logsearch-chatbot',
    kind: 'sponsored',
    institution: 'ucsc',
    title: 'LogSearch Chatbot',
    tagline: 'A chatbot that turns plain-English questions about test logs into DSL queries for Nutanix engineers.',
    summary: [
      "Nutanix's testing has produced over 10 TB of data across multiple test suites, and many employees don't know how to query the database to get the information they need.",
      "The team's chatbot breaks a question into tasks and runs through a workflow that queries the database, returning the results as JSON, tables or raw text. The team fine-tuned lightweight LLMs on more than 1,000 synthetic pairs of questions and DSL queries, connected them with LangChain, and built the interface with React, FastAPI and Okta authentication.",
    ],
    sponsor: 'Nutanix',
    sponsorLogo: nutanixLogo,
    term: '2024-25',
    course: 'CSE 115B/C',
    outcome: 'The DSL model reached 85% accuracy on a Nutanix question test set.',
    highlight: '85% accuracy on a Nutanix question test set',
    team: ['Anusha Rapuru', 'Daniel Phelps', 'Ethan Wong', 'Justin Chung', 'Rajat Maheshwari', 'Vaishnavi Jaligama'],
    thumbnail: {
      src: nutanixLogsearchChatbotThumb,
      alt: "The chatbot's workflow: a question is split into query and contextual tasks, each answered by a model, until the task list is done",
    },
    poster: {
      src: nutanixLogsearchChatbotPoster,
      alt: 'Project poster for the Nutanix LogSearch Chatbot, with the problem, the approach, the workflow diagram and a chart of model accuracy',
      pdfUrl: 'https://drive.google.com/file/d/16v54DSGFRgHX6RTy7YQDxic2Pz9nuwoX/view',
    },
    links: [
      { label: 'CSSPP project page', href: 'https://csspp.engineering.ucsc.edu/capstone/logsearch-chatbot-nutanix-inc/' },
    ],
  },
  // Source: https://github.com/omrynskyi/DAWLab (README)
  {
    slug: 'dawlab',
    kind: 'student',
    institution: 'ucsc',
    title: 'DAWLab',
    tagline: 'Version control for music producers: snapshot, branch and roll back sessions on your own machine.',
    summary: [
      'DAWLab is a Git-like version control system for digital audio workstation (DAW) project files, packaged as a desktop app for macOS, Windows and Linux. It detects and tracks projects from Ableton Live, FL Studio, Logic Pro, Pro Tools and Reaper.',
      'Producers save named versions, browse them in a visual commit graph, try arrangements on a branch, and leave timestamped comments on a mix. Everything stays on their machine, with no account, cloud or internet connection required.',
    ],
    term: 'Fall 2025',
    course: 'CSE 115A',
    team: ['Oleg', 'Anthony', 'Rohit', 'Malco', 'Tora'],
    thumbnail: {
      src: dawlabThumb,
      alt: "DAWLab's project view: saved versions across the top, then the project's files, its instruments and effects, and comments on the mix",
    },
    links: [
      { label: 'Website', href: 'https://dawlab.online' },
      { label: 'GitHub repository', href: 'https://github.com/omrynskyi/DAWLab' },
    ],
  },
];

/** One institution's projects of one kind, in the order they are listed above. */
export function projectsFor(institution: string, kind: ProjectKind): ShowcaseProject[] {
  return PROJECTS.filter((p) => p.institution === institution && p.kind === kind);
}

export function findProject(slug: string): ShowcaseProject | undefined {
  return PROJECTS.find((p) => p.slug === slug);
}
