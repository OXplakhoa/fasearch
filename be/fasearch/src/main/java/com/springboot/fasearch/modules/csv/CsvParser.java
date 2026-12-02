package com.springboot.fasearch.modules.csv;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;

/**
 * RFC 4180 reader for the admin CSV import.
 *
 * UTF-8 is decoded strictly so a Windows-1258 export is refused with a message that names
 * "CSV UTF-8" instead of silently replacing Vietnamese characters. A leading BOM is tolerated,
 * records may end with CRLF or LF, and quoted cells may contain commas, doubled quotes and
 * newlines. Row numbers are record numbers (header = 1), so they match what Excel shows even
 * when a quoted cell spans several physical lines.
 *
 * Excel with a Vietnamese regional setting saves "CSV UTF-8" with semicolons, so the delimiter
 * (comma or semicolon) is detected from the header line. An Excel "sep=" hint line is skipped, and
 * records whose first cell starts with "#" are guidance lines (the template carries some) and
 * are ignored; row numbers still count them.
 */
public final class CsvParser {

    public record Row(int rowNumber, List<String> values) {
    }

    private static final char BOM = '\uFEFF';

    private CsvParser() {
    }

    public static List<Row> parse(byte[] bytes) {
        String text = decode(bytes);
        if (!text.isEmpty() && text.charAt(0) == BOM) {
            text = text.substring(1);
        }
        if (text.indexOf('\u0000') >= 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Tệp có ký tự nhị phân không hợp lệ. Hãy lưu lại dưới dạng CSV UTF-8 rồi tải lại.");
        }

        char delimiter = ',';
        if (text.regionMatches(true, 0, "sep=", 0, 4)) {
            int lineEnd = 0;
            while (lineEnd < text.length() && text.charAt(lineEnd) != '\n' && text.charAt(lineEnd) != '\r') {
                lineEnd++;
            }
            String hint = text.substring(4, lineEnd).strip();
            if (lineEnd < text.length() && text.charAt(lineEnd) == '\r') {
                lineEnd++;
            }
            if (lineEnd < text.length() && text.charAt(lineEnd) == '\n') {
                lineEnd++;
            }
            text = text.substring(lineEnd);
            delimiter = hint.equals(",") || hint.equals(";") ? hint.charAt(0) : detectDelimiter(text);
        } else {
            delimiter = detectDelimiter(text);
        }

        List<Row> rows = new ArrayList<>();
        List<String> values = new ArrayList<>();
        StringBuilder cell = new StringBuilder();
        boolean quoted = false;
        boolean afterQuote = false;
        boolean atCellStart = true;
        int rowNumber = 1;
        int index = 0;

        while (index < text.length()) {
            char current = text.charAt(index);
            if (quoted) {
                if (current == '"') {
                    if (index + 1 < text.length() && text.charAt(index + 1) == '"') {
                        cell.append('"');
                        index += 2;
                        continue;
                    }
                    quoted = false;
                    afterQuote = true;
                    index++;
                    continue;
                }
                cell.append(current);
                index++;
                continue;
            }
            if (afterQuote) {
                if (current == delimiter) {
                    values.add(cell.toString());
                    cell.setLength(0);
                    afterQuote = false;
                    atCellStart = true;
                    index++;
                    continue;
                }
                if (current == '\r' || current == '\n') {
                    values.add(cell.toString());
                    rows.add(new Row(rowNumber, List.copyOf(values)));
                    values.clear();
                    cell.setLength(0);
                    rowNumber++;
                    atCellStart = true;
                    afterQuote = false;
                    index += (current == '\r' && index + 1 < text.length()
                            && text.charAt(index + 1) == '\n') ? 2 : 1;
                    continue;
                }
                if (current == ' ' || current == '\t') {
                    index++;
                    continue;
                }
                throw new AppException(ErrorCode.INVALID_REQUEST,
                        "Dòng " + rowNumber + ": có ký tự thừa sau dấu ngoặc kép đóng.");
            }
            if (current == '"') {
                if (!atCellStart) {
                    throw new AppException(ErrorCode.INVALID_REQUEST,
                            "Dòng " + rowNumber + ": dấu ngoặc kép phải đứng ở đầu ô.");
                }
                quoted = true;
                atCellStart = false;
                index++;
                continue;
            }
            if (current == delimiter) {
                values.add(cell.toString());
                cell.setLength(0);
                atCellStart = true;
                index++;
                continue;
            }
            if (current == '\r' || current == '\n') {
                values.add(cell.toString());
                rows.add(new Row(rowNumber, List.copyOf(values)));
                values.clear();
                cell.setLength(0);
                rowNumber++;
                atCellStart = true;
                index += (current == '\r' && index + 1 < text.length()
                        && text.charAt(index + 1) == '\n') ? 2 : 1;
                continue;
            }
            cell.append(current);
            atCellStart = false;
            index++;
        }

        if (quoted) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Dòng " + rowNumber + ": dấu ngoặc kép chưa đóng.");
        }
        if (afterQuote || !values.isEmpty() || cell.length() > 0) {
            values.add(cell.toString());
            rows.add(new Row(rowNumber, List.copyOf(values)));
        }

        rows.removeIf(row -> row.values().stream().allMatch(String::isEmpty) || isGuidance(row.values()));
        if (rows.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Tệp CSV trống. Tải tệp mẫu, điền dữ liệu rồi tải lên lại.");
        }
        return rows;
    }

    /**
     * A guidance line is a single "#..." cell with every other cell empty. A data row whose product
     * name merely starts with "#" (e.g. "#1 Áo thun;Áo thun;...") has other values and is kept.
     */
    static boolean isGuidance(List<String> values) {
        if (values.isEmpty() || !values.get(0).stripLeading().startsWith("#")) {
            return false;
        }
        for (int index = 1; index < values.size(); index++) {
            if (!values.get(index).isBlank()) {
                return false;
            }
        }
        return true;
    }

    /** Semicolon when the first non-comment line has more semicolons than commas outside quotes. */
    private static char detectDelimiter(String text) {
        int commas = 0;
        int semicolons = 0;
        boolean quoted = false;
        boolean comment = false;
        boolean lineStart = true;
        for (int index = 0; index < text.length(); index++) {
            char current = text.charAt(index);
            if (lineStart) {
                lineStart = false;
                comment = current == '#';
            }
            if (current == '"') {
                quoted = !quoted;
            } else if (!quoted && (current == '\n' || current == '\r')) {
                if (!comment && (commas > 0 || semicolons > 0)) {
                    break;
                }
                lineStart = true;
                commas = 0;
                semicolons = 0;
            } else if (!quoted && !comment) {
                if (current == ',') {
                    commas++;
                } else if (current == ';') {
                    semicolons++;
                }
            }
        }
        return semicolons > commas ? ';' : ',';
    }

    private static String decode(byte[] bytes) {
        CharsetDecoder decoder = StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT);
        try {
            return decoder.decode(ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException exception) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Tệp không phải UTF-8. Trong Excel, chọn \"CSV UTF-8 (Comma delimited)\" rồi lưu lại.");
        }
    }
}
