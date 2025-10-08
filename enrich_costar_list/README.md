# CoStar Property Contact Enrichment

Automated script to enrich real estate property data with key contact information using AI and the Hunter.io API.

## Features

- Reads CoStar property data from XLSX files
- Identifies target companies (Owner → Developer → Property Manager → Marketing Company)
- Uses Claude AI to find **all** key people in marketing/sales/leasing roles
- Enriches data with contact emails, phone numbers, and LinkedIn profiles via Hunter.io
- Outputs JSON file with essential property fields + array of all contacts found

## Prerequisites

- Node.js 18+ and pnpm
- Anthropic API key (for Claude AI)
- Hunter.io API key

## Setup

1. Install dependencies:
```bash
pnpm install
```

2. Configure environment variables in `.env`:
```env
ANTHROPIC_API_KEY=your_anthropic_api_key
AI_MODEL=claude-sonnet-4-20250514
HUNTER_API_KEY=your_hunter_api_key
MAX_ROWS=10  # Optional: limit number of rows to process
```

3. Place your CoStar XLSX file in the `input/` directory

## Usage

### Development mode (with live reload):
```bash
pnpm dev
```

### Production build:
```bash
pnpm build
pnpm start
```

## Configuration

### Environment Variables

- `ANTHROPIC_API_KEY` (required): Your Anthropic API key
- `AI_MODEL` (optional): Claude model to use (default: claude-sonnet-4-20250514)
- `HUNTER_API_KEY` (required): Your Hunter.io API key
- `MAX_ROWS` (optional): Maximum rows to process (default: 10, set to 0 for all rows)

### Input File Format

The script expects an XLSX file with the following key columns:
- Property Address, Property Name, City, State
- Owner Name, Developer Name, Property Manager Name
- And all other standard CoStar fields

**Note:** The first column (empty header) is automatically skipped.

## Output

The script generates a JSON file in the `output/` directory:

**Enriched JSON file** (`enriched_properties_YYYY-MM-DD_HH-MM-SS.json`):

```json
[
  {
    "property": {
      "propertyAddress": "123 Main St",
      "propertyName": "The Residences",
      "city": "Austin",
      "state": "TX",
      "zip": "78701",
      "buildingStatus": "Existing",
      "yearBuilt": 2020,
      "class": "A",
      "units": 250,
      "ownerName": "XYZ Properties",
      "developerName": "ABC Developers",
      "propertyManagerName": "Management Co"
    },
    "contacts": [
      {
        "fullName": "John Doe",
        "role": "VP Marketing",
        "email": "john@xyz.com",
        "phone": "+1234567890",
        "linkedinUrl": "https://linkedin.com/in/john",
        "companyName": "XYZ Properties",
        "companySource": "Owner"
      },
      {
        "fullName": "Jane Smith",
        "role": "Director of Sales",
        "email": "jane@xyz.com",
        "phone": "",
        "linkedinUrl": "",
        "companyName": "XYZ Properties",
        "companySource": "Owner"
      }
    ]
  }
]
```

**Key features:**
- Each property contains only essential fields (not all 65+ columns)
- `contacts` array includes **ALL** people found (not just the first)
- Contacts are included even if email/phone/LinkedIn are not found
- Multiple contacts per property when AI identifies them

## How It Works

1. **Read Input**: Loads XLSX file from `input/` directory
2. **Select Company**: For each property, selects target company in priority order:
   - Owner Name (first priority)
   - Developer Name
   - Property Manager Name
   - Marketing Company (inferred)
3. **Find People**: Uses Claude AI to identify **ALL** key contacts at the company (marketing/sales/leasing)
4. **Get Contact Info**: For **EACH** person found, uses Hunter.io to find email, phone, LinkedIn
5. **Write Output**: Generates JSON file with essential property fields + array of all contacts

## API Rate Limits

- **Hunter.io Free Tier**: 25 requests/month
- **Hunter.io Paid Tier**: Varies by plan
- The script includes automatic rate limiting delays between API calls

## Project Structure

```
enrich_costar_list/
├── src/
│   ├── index.ts              # Main entry point
│   ├── types.ts              # TypeScript interfaces
│   ├── fileReader.ts         # XLSX reading logic
│   ├── companySelector.ts    # Company selection logic
│   ├── anthropicService.ts   # Claude AI integration
│   ├── hunterService.ts      # Hunter.io API integration
│   └── fileWriter.ts         # Output file generation
├── input/                    # Place input XLSX files here
├── output/                   # Generated enriched files
├── .env                      # API keys and configuration
├── package.json
├── tsconfig.json
└── README.md
```

## Error Handling

- Invalid or missing property data is skipped with warnings
- API failures are logged but don't stop processing
- Empty results are handled gracefully
- All properties appear in output file (with or without enrichment)

## Troubleshooting

### "No XLSX file found"
- Ensure your XLSX file is in the `input/` directory

### "ANTHROPIC_API_KEY not found"
- Check that `.env` file exists and contains valid API keys

### "Hunter.io rate limit exceeded"
- You've hit your API quota - upgrade plan or wait for reset
- Check quota with the API quota check at script startup

### "No contacts found by AI"
- The AI couldn't find specific people for that company
- Try adjusting the AI prompt in `anthropicService.ts`
- Some small/private companies may not have public contact info

## Development

### Adding New Features

The codebase is modular. Each service can be extended independently:
- Modify `companySelector.ts` to change company selection logic
- Update `anthropicService.ts` to improve AI prompts
- Enhance `hunterService.ts` to use additional Hunter.io endpoints

### Running Tests

Currently no automated tests. Manual testing:
```bash
# Test with limited rows
MAX_ROWS=5 pnpm dev
```

## License

ISC
