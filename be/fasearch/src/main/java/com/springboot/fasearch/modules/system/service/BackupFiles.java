package com.springboot.fasearch.modules.system.service;

import static java.nio.file.LinkOption.NOFOLLOW_LINKS;
import static java.nio.file.StandardCopyOption.ATOMIC_MOVE;
import static java.nio.file.StandardOpenOption.READ;
import static java.nio.file.StandardOpenOption.WRITE;

import java.io.IOException;
import java.io.InputStream;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFileAttributes;
import java.nio.file.attribute.PosixFilePermissions;
import java.nio.file.attribute.UserPrincipal;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import com.springboot.fasearch.modules.system.config.SystemBackupProperties;

@Component
public class BackupFiles {
    private static final Pattern ARCHIVE_NAME = Pattern.compile("[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,240}\\.dump");
    private final Path directory;

    public BackupFiles(SystemBackupProperties props) {
        directory = props.getBackupDir();
    }

    public Path prepare() throws IOException {
        Path current = directory.getRoot();
        for (Path segment : directory) {
            current = current.resolve(segment);
            if (Files.notExists(current, NOFOLLOW_LINKS)) {
                try {
                    Files.createDirectory(current, PosixFilePermissions.asFileAttribute(
                            PosixFilePermissions.fromString("rwx------")));
                } catch (java.nio.file.FileAlreadyExistsException ignored) {
                    // Another request initialized this component. Validate the result below.
                }
            }
            verifyDirectory(current);
        }
        return directory;
    }

    private void verifyDirectory(Path path) throws IOException {
        PosixFileAttributes attrs = Files.readAttributes(path, PosixFileAttributes.class, NOFOLLOW_LINKS);
        int mode = (Integer) Files.getAttribute(path, "unix:mode", NOFOLLOW_LINKS);
        UserPrincipal owner = serviceOwner();
        if (!attrs.isDirectory()
                || (!attrs.owner().equals(owner) && !attrs.owner().equals(Files.getOwner(directory.getRoot())))
                || ((mode & 0022) != 0 && (mode & 01000) == 0)
                || (path.equals(directory) && (!attrs.owner().equals(owner) || (mode & 07777) != 0700))) {
            throw new IOException("BACKUP_STORAGE_UNSAFE");
        }
    }

    private void verifyExistingDirectory() throws IOException {
        Path current = directory.getRoot();
        for (Path segment : directory) {
            current = current.resolve(segment);
            verifyDirectory(current);
        }
    }

    public Path temporaryFile() throws IOException {
        return Files.createTempFile(prepare(), "backup-", ".part",
                PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
    }

    public Path destination(String name) throws IOException {
        if (!ARCHIVE_NAME.matcher(name).matches()) {
            throw new IOException("BACKUP_FILE_UNSAFE");
        }
        return prepare().resolve(name);
    }

    public Path archive(String name) throws IOException {
        Path archive = destination(name);
        verifyFile(archive);
        return archive;
    }

    public InputStream open(Path path) throws IOException {
        verifyFile(path);
        return Files.newInputStream(path, READ, NOFOLLOW_LINKS);
    }

    public String readControl(String name) throws IOException {
        try {
            verifyExistingDirectory();
            try (InputStream in = open(directory.resolve(name))) {
                byte[] bytes = in.readNBytes(257);
                if (bytes.length > 256) {
                    throw new IOException("BACKUP_CONTROL_INVALID");
                }
                return new String(bytes, java.nio.charset.StandardCharsets.UTF_8);
            }
        } catch (NoSuchFileException ex) {
            return null;
        }
    }

    public void writeControl(String name, String value) throws IOException {
        Path temp = temporaryFile();
        try {
            Files.writeString(temp, value, WRITE, NOFOLLOW_LINKS);
            publish(temp, directory.resolve(name));
        } finally {
            Files.deleteIfExists(temp);
        }
    }

    public void publish(Path temp, Path target) throws IOException {
        try (FileChannel channel = FileChannel.open(temp, WRITE, NOFOLLOW_LINKS)) {
            channel.force(true);
        }
        Files.move(temp, target, ATOMIC_MOVE);
        syncDirectory();
    }

    public void syncDirectory() throws IOException {
        try (FileChannel channel = FileChannel.open(directory, READ, NOFOLLOW_LINKS)) {
            channel.force(true);
        }
    }

    private static void verifyFile(Path file) throws IOException {
        PosixFileAttributes attrs = Files.readAttributes(file, PosixFileAttributes.class, NOFOLLOW_LINKS);
        int mode = (Integer) Files.getAttribute(file, "unix:mode", NOFOLLOW_LINKS);
        int links = (Integer) Files.getAttribute(file, "unix:nlink", NOFOLLOW_LINKS);
        if (!attrs.isRegularFile() || !attrs.owner().equals(serviceOwner()) || (mode & 07777) != 0600 || links != 1) {
            throw new IOException("BACKUP_FILE_UNSAFE");
        }
    }

    private static UserPrincipal serviceOwner() throws IOException {
        return Files.getOwner(Path.of("/proc/self").toRealPath());
    }
}
