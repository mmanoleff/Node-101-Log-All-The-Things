//imports and dependencies
const express = require('express'); //web framework for creating the server and handling routes
const morgan = require('morgan'); //HTTP request logger middleware
const fs = require('fs');   //built-in node.js file system module for reading and writing files
const path = require('path'); //built-in node.js module for handling file and directory paths

const app = express(); //create an Express application instance

// Define the path for the log file
// __dirname is the current directory (server/), '..' goes up one level to project root
const logFilePath = path.join(__dirname, '..', 'log.csv');

// Maximum number of lines allowed in a log file before rotation
const MAX_LOG_LINES = 20;

// Function to count lines in the log file
// Returns the number of lines currently in log.csv
function countLogLines(callback) {
  // Read the log file
  fs.readFile(logFilePath, 'utf8', (err, data) => {
    // If file doesn't exist or can't be read, assume 0 lines
    if (err) {
      return callback(0);
    }
    
    // Split file into lines and count non-empty ones
    const lines = data.split('\n').filter(line => line.trim().length > 0);
    callback(lines.length);
  });
}

// Function to rotate log files
// Renames log.csv to log1.csv, log1.csv to log2.csv, etc.
function rotateLogs(callback) {
  // Find the highest numbered log file that exists
  // We'll check log1.csv, log2.csv, log3.csv, etc.
  let maxLogNumber = 0;
  
  // Check for existing numbered log files (up to 100 to be safe)
  function findMaxLogNumber(num) {
    // If we've checked 100 files, stop
    if (num > 100) {
      return renameFiles();
    }
    
    // Create path for logN.csv (e.g., log1.csv, log2.csv)
    const logFile = path.join(__dirname, '..', `log${num}.csv`);
    
    // Check if this numbered log file exists
    fs.access(logFile, fs.constants.F_OK, (err) => {
      if (!err) {
        // File exists, update maxLogNumber
        maxLogNumber = num;
      }
      // Check the next number
      findMaxLogNumber(num + 1);
    });
  }
  
  // Rename all log files, incrementing their numbers
  // log2.csv becomes log3.csv, log1.csv becomes log2.csv, etc.
  function renameFiles() {
    // If no numbered logs exist, maxLogNumber is 0
    if (maxLogNumber === 0) {
      // Just rename log.csv to log1.csv
      const newPath = path.join(__dirname, '..', 'log1.csv');
      fs.rename(logFilePath, newPath, (err) => {
        if (err) {
          console.error('Error renaming log file:', err);
        }
        // Create new log.csv with header
        createNewLogFile(callback);
      });
    } else {
      // Rename files from highest number down to 1
      // We go backwards to avoid overwriting files
      // Example: rename log2.csv to log3.csv before renaming log1.csv to log2.csv
      renameFromNumber(maxLogNumber);
    }
  }
  
  // Recursively rename files from high to low numbers
  function renameFromNumber(num) {
    if (num === 0) {
      // When we reach 0, rename the main log.csv to log1.csv
      const newPath = path.join(__dirname, '..', 'log1.csv');
      fs.rename(logFilePath, newPath, (err) => {
        if (err) {
          console.error('Error renaming log file:', err);
        }
        // Create new log.csv with header
        createNewLogFile(callback);
      });
      return;
    }
    
    // Rename logN.csv to log(N+1).csv
    const oldPath = path.join(__dirname, '..', `log${num}.csv`);
    const newPath = path.join(__dirname, '..', `log${num + 1}.csv`);
    
    fs.rename(oldPath, newPath, (err) => {
      if (err && err.code !== 'ENOENT') {
        // ENOENT means file doesn't exist, which is okay
        console.error(`Error renaming log${num}.csv:`, err);
      }
      // Continue with the next lower number
      renameFromNumber(num - 1);
    });
  }
  
  // Start the search from log1.csv
  findMaxLogNumber(1);
}

// Function to create a new log file with header
function createNewLogFile(callback) {
  // Write the CSV header to the new log.csv
  const header = 'Agent,Time,Method,Resource,Version,Status\n';
  fs.writeFile(logFilePath, header, (err) => {
    if (err) {
      console.error('Error creating new log file:', err);
    }
    // Call the callback when done
    if (callback) callback();
  });
}

// Custom Morgan token format that also logs to console
// tokens is an object with functions to get request/response data
// req is the request object, res is the response object
morgan.format('custom-csv', (tokens, req, res) => {
  // Get user agent (browser/client info) and remove all commas to prevent breaking CSV format
  let agent = tokens['user-agent'](req, res) || ''; // Get user agent or empty string if none
  agent = agent.split(',').join(''); // Split by comma creates array, join with empty string removes commas
  
  // Format HTTP version as "HTTP/1.1" instead of just "1.1"
  const httpVersion = 'HTTP/' + tokens['http-version'](req, res);
  
  // Create CSV line by joining all values with commas
  const logLine = [
    agent,                              // User agent (browser/client)
    tokens.date(req, res, 'iso'),       // Current timestamp in ISO format (2024-12-02T10:30:45.123Z)
    tokens.method(req, res),            // HTTP method (GET, POST, PUT, DELETE, etc.)
    tokens.url(req, res),               // URL path requested (/, /logs, /api/users, etc.)
    httpVersion,                        // HTTP version (HTTP/1.1, HTTP/2.0, etc.)
    tokens.status(req, res)             // Response status code (200, 404, 500, etc.)
  ].join(','); // Join array elements with commas to create CSV string
  
  // Log to console for tests (tests check if console.log was called)
  console.log(logLine);
  
  // Check if log rotation is needed before appending
  countLogLines((lineCount) => {
    // If we've reached or exceeded the max lines, rotate logs
    if (lineCount >= MAX_LOG_LINES) {
      rotateLogs(() => {
        // After rotation, append to the new log file
        appendToLog(logLine);
      });
    } else {
      // No rotation needed, just append
      appendToLog(logLine);
    }
  });
  
  // Return the log line (Morgan uses this internally)
  return logLine;
});

// Helper function to append a line to the log file
function appendToLog(logLine) {
  // Append the log line to the CSV file
  // logLine + '\n' adds a newline character at the end
  fs.appendFile(logFilePath, logLine + '\n', (err) => {
    // Callback function runs after file operation completes
    if (err) {
      console.error('Error writing to log file:', err);
    }
  });
}

// applies middleware to log all requests in custom CSV format
// Every incoming request will trigger the morgan function above
app.use(morgan('custom-csv'));

// Route to return "ok" with 200 status
// When user visits http://localhost:3000/ they get "ok" response
app.get('/', (req, res) => {
  res.status(200).send('ok'); // Set status to 200 and send "ok" as response body
});

// Route to return logs as JSON array
// When user visits http://localhost:3000/logs they get all logs as JSON
app.get('/logs', (req, res) => {
  // Read the entire log.csv file
  // 'utf8' means read as text (not binary)
  // (err, data) is a callback that runs after reading completes
  fs.readFile(logFilePath, 'utf8', (err, data) => {
    // If there's an error reading the file, return error response
    if (err) {
      return res.status(500).json({ error: 'Failed to read log file' });
    }

    // Split by newline and filter out empty lines
    // Split the entire file content into an array of lines
    let lines = data.split('\n'); // Split at every newline character
    
    // Remove carriage return characters and filter out empty lines
    // Windows uses \r\n for newlines, so we need to remove \r
    lines = lines.map(line => {
      // Check if line ends with carriage return character
      if (line.endsWith('\r')) {
        return line.slice(0, -1); // Remove last character (the \r)
      }
      return line; // Return line unchanged if no \r
    }).filter(line => line.length > 0); // Keep only non-empty lines
    
    // If only header exists or file is empty, return empty array
    // lines.length of 0 means empty file, 1 means only header row
    if (lines.length <= 1) {
      return res.json([]); // Return empty JSON array
    }

    // Get the header row and split it into column names
    // First line is "Agent,Time,Method,Resource,Version,Status"
    const headers = lines[0].split(','); // Creates array: ['Agent', 'Time', 'Method', ...]
    
    // Parse each line into an object
    // lines.slice(1) gets all lines except the first (skips header)
    const logs = lines.slice(1).map(line => {
      // Split by comma and trim whitespace/newlines from each value
      // line.split(',') creates array of values for this row
      const values = line.split(',').map(val => val.trim()); // trim() removes whitespace
      
      const logEntry = {}; // Create empty object for this log entry
      
      // Loop through each header and create a property in the object
      // Example: logEntry['Agent'] = 'Mozilla/5.0...'
      headers.forEach((header, index) => {
        logEntry[header] = values[index] || ''; // Use empty string if value doesn't exist
      });
      
      // Return the completed log entry object
      // Example: { Agent: "Mozilla...", Time: "2024-12-02...", Method: "GET", ... }
      return logEntry;
    }); // End of map, logs is now an array of objects

    // Return array directly (not wrapped in an object like {logs: []})
    // Tests expect plain array: [{...}, {...}] not {logs: [{...}, {...}]}
    res.json(logs);
  });
});

// 404 handler - catches all requests that don't match any route above
// This must be defined AFTER all other routes
// If no route matches, this middleware runs
app.use((req, res) => {
  res.status(404).json({ error: 'Resource not found' });
});

// Export the app so it can be imported by index.js (to start server) and tests
module.exports = app;