const axios = require('axios');

const BASE_URL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
const DB = 'pubmed';

async function fetchArticles(keyword) {
    try {
        console.log(`Fetching articles for: ${keyword}...`);

        // 1. ESearch: Get WebEnv and QueryKey
        const searchUrl = `${BASE_URL}/esearch.fcgi`;
        const searchParams = {
            db: DB,
            term: keyword,
            retmode: 'json',
            retmax: 5,
            usehistory: 'y',
            reldate: 365,
            datetype: 'pdat'
        };
        
        const searchRes = await axios.get(searchUrl, { params: searchParams });
        const esearchResult = searchRes.data.esearchresult;
        
        if (!esearchResult.count || esearchResult.count === "0") {
            console.log(`No articles found for ${keyword}`);
            return [];
        }

        const queryKey = esearchResult.querykey;
        const webEnv = esearchResult.webenv;

        // 2. EFetch: Get Full Data (Abstracts + Metadata) using WebEnv
        const fetchUrl = `${BASE_URL}/efetch.fcgi`;
        const fetchParams = {
            db: DB,
            query_key: queryKey,
            WebEnv: webEnv,
            retstart: 0,
            retmax: 5,
            rettype: 'abstract',
            retmode: 'xml'
        };

        const fetchRes = await axios.get(fetchUrl, { params: fetchParams });
        const xmlData = fetchRes.data;

        // 3. Parse XML
        return parsePubmedXml(xmlData);

    } catch (error) {
        console.error(`Error fetching data for ${keyword}:`, error.message);
        return [];
    }
}

function parsePubmedXml(xmlData) {
    // Split into individual articles
    const articleRegex = /<PubmedArticle>([\s\S]*?)<\/PubmedArticle>/g;
    const articles = [];
    let match;

    while ((match = articleRegex.exec(xmlData)) !== null) {
        const articleXml = match[1];
        
        articles.push({
            "Title": extractTag(articleXml, 'ArticleTitle'),
            "Abstract": extractAbstract(articleXml),
            "PublicationDate": extractPubDate(articleXml),
            "AuthorsJournal": formatAuthorsJournal(articleXml),
            "PubMedLink": extractPubMedLink(articleXml)
        });
    }

    return articles;
}

function extractTag(xml, tagName) {
    const regex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
    const match = xml.match(regex);
    return match ? cleanText(match[1]) : "";
}

function extractAbstract(xml) {
    // Abstracts can have multiple sections
    const regex = /<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/g;
    let parts = [];
    let match;
    while ((match = regex.exec(xml)) !== null) {
        parts.push(cleanText(match[1]));
    }
    const fullAbstract = parts.join(' ');
    // Truncate to ~2-3 lines
    return fullAbstract.length > 300 ? fullAbstract.substring(0, 300) + "..." : fullAbstract;
}

function extractPubDate(xml) {
    // Try PubDate (Year, Month, Day) or MedlineDate
    const pubDateBlock = extractTag(xml, 'PubDate');
    if (!pubDateBlock) return "";

    const year = extractTag(pubDateBlock, 'Year');
    const month = extractTag(pubDateBlock, 'Month');
    const day = extractTag(pubDateBlock, 'Day');
    
    if (year) {
        return `${year} ${month} ${day}`.trim();
    }
    return extractTag(pubDateBlock, 'MedlineDate');
}

function formatAuthorsJournal(xml) {
    // Authors
    const authors = [];
    const authorListRegex = /<Author ValidYN="Y">([\s\S]*?)<\/Author>/g;
    let match;
    while ((match = authorListRegex.exec(xml)) !== null) {
        const lastName = extractTag(match[1], 'LastName');
        const foreName = extractTag(match[1], 'ForeName') || extractTag(match[1], 'Initials');
        if (lastName) authors.push(`${lastName} ${foreName}`);
    }
    const authorsStr = authors.length > 0 ? authors.join(', ') : "Unknown Authors";
    
    // Journal
    const journalTitle = extractTag(xml, 'Title') || extractTag(xml, 'ISOAbbreviation');
    
    return `${authorsStr} - ${journalTitle}`;
}

function extractPubMedLink(xml) {
    const pmid = extractTag(xml, 'PMID');
    return pmid ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` : "";
}

function cleanText(text) {
    return text ? text.replace(/<[^>]+>/g, '') // Remove HTML tags
                      .replace(/\s+/g, ' ') // Collapse whitespace
                      .trim() : "";
}

(async () => {
    console.log("Starting PubMed Search...");
    const results = await fetchArticles('diabetes');
    console.log(JSON.stringify(results, null, 2));
})();
